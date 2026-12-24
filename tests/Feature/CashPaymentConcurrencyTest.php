<?php

use App\Models\CashTransaction;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Database\Connection;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;

require_once dirname(__DIR__).'/CashPaymentFixtures.php';

uses(DatabaseMigrations::class);

test('cash transaction retries one injected deadlock outside any test wrapper transaction', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $attempts = 0;
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection) use (&$attempts): void {
        if (str_starts_with(strtolower($sql), 'insert into `cash_transactions`') && ++$attempts === 1) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO = 1213, MESSAGE_TEXT = 'Injected deadlock'");
        }
    });

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();

    expect($attempts)->toBe(2);
    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 1);
});

test('independent cash requests serialize at the table or order guard and settle only once', function (bool $sameActor, string $type) {
    $actor = cashPaymentUser();
    $other = $sameActor ? $actor : cashPaymentUser('admin');
    $order = cashPaymentOrder($actor, attributes: ['order_type' => $type]);
    $requests = array_map(fn (User $user): array => [
        'path' => '/api/orders/'.$order->id.'/payments', 'auth' => $user->createToken('cash race')->plainTextToken,
        'body' => ['method' => 'cash', 'tendered_amount' => 200000],
    ], [$actor, $other]);
    config(['database.connections.cash_blocker' => config('database.connections.mysql')]);
    $blocker = DB::connection('cash_blocker');
    $guardTable = $type === 'dine_in' ? 'tables' : 'orders';
    $guardId = $type === 'dine_in' ? $order->table_id : $order->id;
    $blocker->beginTransaction();
    $blocker->table($guardTable)->where('id', $guardId)->lockForUpdate()->first();
    $script = <<<'PHP'
require 'vendor/autoload.php';
try {
    $xml = (new PHPUnit\TextUI\XmlConfiguration\Loader)->load(getcwd().'/phpunit.xml');
    (new PHPUnit\TextUI\Configuration\PhpHandler)->handle($xml->php());
    require 'tests/bootstrap.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    $db = $app->make('db')->connection();
    if (!$app->environment('testing') || $app->configurationIsCached() || $db->getDatabaseName() !== 'pos_runner_test' || $db->getConfig('host') !== '127.0.0.1' || $db->scalar('SELECT @@server_uuid') !== getenv('EXPECTED_SERVER_UUID')) {
        throw new RuntimeException('Unsafe cash concurrency target');
    }
    echo 'READY:'.$db->scalar('SELECT CONNECTION_ID()').PHP_EOL;
    flush();
    $input = json_decode(fgets(STDIN), true, flags: JSON_THROW_ON_ERROR);
    $request = Illuminate\Http\Request::create($input['path'], 'POST', [], [], [], [
        'HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer '.$input['auth'],
    ], json_encode($input['body'], JSON_THROW_ON_ERROR));
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $response = $kernel->handle($request);
    echo json_encode(['status' => $response->getStatusCode(), 'data' => json_decode($response->getContent(), true)['data'] ?? null]).PHP_EOL;
    $kernel->terminate($request, $response);
} catch (Throwable $error) {
    echo json_encode(['error_class' => get_class($error)]).PHP_EOL;
    exit(1);
}
PHP;
    $processes = [];
    $streams = [];
    $blocked = [];
    try {
        try {
            foreach ($requests as $request) {
                $stream = new InputStream;
                $stream->write(json_encode($request, JSON_THROW_ON_ERROR)."\n");
                $process = new Process([PHP_BINARY, '-r', $script], base_path(), ['EXPECTED_SERVER_UUID' => DB::scalar('SELECT @@server_uuid')]);
                $process->setInput($stream);
                $process->setTimeout(30);
                $process->start();
                $processes[] = $process;
                $streams[] = $stream;
            }
            $deadline = microtime(true) + 10;
            do {
                $ids = [];
                foreach ($processes as $process) {
                    if (preg_match('/READY:(\d+)/', $process->getOutput(), $match)) {
                        $ids[] = (int) $match[1];
                    }
                }
                if (count(array_unique($ids)) === 2) {
                    $queries = DB::select('SELECT ID, INFO FROM information_schema.PROCESSLIST WHERE ID IN (?, ?)', $ids);
                    $blocked = array_filter($queries, fn (object $query): bool => str_contains(strtolower($query->INFO ?? ''), 'from `'.$guardTable.'`') && str_contains(strtolower($query->INFO ?? ''), 'for update'));
                }
                if (count($blocked) === 2 || ! array_filter($processes, fn (Process $process): bool => $process->isRunning())) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
        } finally {
            $blocker->rollBack();
            DB::purge('cash_blocker');
            foreach ($streams as $stream) {
                $stream->close();
            }
        }
        $deadline = microtime(true) + 20;
        while (array_filter($processes, fn (Process $process): bool => $process->isRunning()) && microtime(true) < $deadline) {
            foreach ($processes as $process) {
                $process->getOutput();
            }
            usleep(20000);
        }
        $responses = [];
        foreach ($processes as $process) {
            expect($process->wait())->toBe(0, $process->getErrorOutput());
            $lines = array_values(array_filter(explode("\n", trim($process->getOutput()))));
            $responses[] = json_decode(end($lines), true, flags: JSON_THROW_ON_ERROR);
        }
    } finally {
        foreach ($processes as $process) {
            if ($process->isRunning()) {
                $process->stop();
            }
        }
    }

    expect($blocked)->toHaveCount(2, 'Both independent connections must reach the canonical held row guard');
    $statuses = array_column($responses, 'status');
    sort($statuses);
    expect($statuses)->toBe($sameActor ? [200, 201] : [201, 409]);
    expect(Payment::count())->toBe(1);
    expect(CashTransaction::count())->toBe(1);
    expect($order->fresh()->status)->toBe('completed');
    expect(Payment::sole()->amount)->toBe(184800);
    expect(CashTransaction::sole()->amount)->toBe(184800);
    expect($order->fresh()->completed_at->equalTo(Payment::sole()->paid_at))->toBeTrue();
    if ($sameActor) {
        expect($responses[0]['data'])->toBe($responses[1]['data']);
    }
})->with(['different actors' => false, 'same actor replay' => true])->with(['dine_in', 'takeaway']);
