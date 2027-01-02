<?php

use App\Models\CashTransaction;
use App\Models\Payment;
use Illuminate\Database\Connection;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;

require_once dirname(__DIR__).'/QrisPaymentFixtures.php';

uses(DatabaseMigrations::class);

test('qris finalization retries an injected deadlock without repeating provider verification', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);
    $attempts = 0;
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection) use (&$attempts): void {
        if (str_starts_with(strtolower($sql), 'insert into `cash_transactions`') && ++$attempts === 1) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO = 1213, MESSAGE_TEXT = 'Injected QRIS deadlock'");
        }
    });

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();

    expect($attempts)->toBe(2);
    Http::assertSentCount(1);
    expect(Payment::count())->toBe(1);
    expect(CashTransaction::count())->toBe(1);
});

test('independent QRIS initiation cash and finalizer processes serialize at canonical row guards', function (string $scenario, string $type) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['order_type' => $type]);
    $auth = $actor->createToken('qris race')->plainTextToken;
    $requests = [
        ['path' => '/api/orders/'.$order->id.'/payments', 'auth' => $auth, 'body' => ['method' => 'qris']],
        ['path' => '/api/orders/'.$order->id.'/payments', 'auth' => $auth, 'body' => ['method' => 'qris']],
    ];
    $status = null;
    if ($scenario === 'cash race') {
        $requests[1]['body'] = ['method' => 'cash', 'tendered_amount' => 200000];
    } elseif ($scenario === 'finalizers') {
        $payment = qrisInitiate($this, $actor, $order);
        $status = qrisProviderStatus($payment);
        $requests = [
            ['path' => '/api/orders/'.$order->id.'/payments/'.$payment->id.'/reconcile', 'auth' => $auth, 'body' => []],
            ['path' => '/api/payments/midtrans/notifications', 'auth' => null, 'body' => qrisNotification($payment)],
        ];
    }
    foreach ($requests as &$request) {
        $request['settings'] = config('services.midtrans');
        $request['provider_status'] = $status;
    }
    unset($request);
    config(['database.connections.qris_blocker' => config('database.connections.mysql')]);
    $blocker = DB::connection('qris_blocker');
    $guardTable = $type === 'dine_in' ? 'tables' : 'orders';
    $blocker->beginTransaction();
    $blocker->table($guardTable)->where('id', $type === 'dine_in' ? $order->table_id : $order->id)->lockForUpdate()->first();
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
        throw new RuntimeException('Unsafe QRIS concurrency target');
    }
    echo 'READY:'.$db->scalar('SELECT CONNECTION_ID()').PHP_EOL;
    flush();
    $input = json_decode(fgets(STDIN), true, flags: JSON_THROW_ON_ERROR);
    config(['app.key' => 'base64:'.base64_encode(str_repeat('q',32)), 'services.midtrans' => $input['settings']]);
    Illuminate\Support\Facades\Http::preventStrayRequests();
    $creates = 0;
    $gets = 0;
    Illuminate\Support\Facades\Http::fake([
        'https://app.sandbox.midtrans.com/snap/v1/transactions' => function () use (&$creates) {
            $creates++;
            return Illuminate\Support\Facades\Http::response(['token'=>'test-token','redirect_url'=>'https://app.sandbox.midtrans.com/snap/v2/vtweb/test-token'],201);
        },
        'https://api.sandbox.midtrans.com/v2/*/status' => function () use (&$gets,$input) {
            $gets++;
            return Illuminate\Support\Facades\Http::response($input['provider_status']);
        },
    ]);
    $request = Illuminate\Http\Request::create($input['path'],'POST',[],[],[],[
        'HTTP_ACCEPT'=>'application/json','CONTENT_TYPE'=>'application/json',
        'HTTP_AUTHORIZATION'=>'Bearer '.($input['auth'] ?? ''),
    ],json_encode($input['body'],JSON_THROW_ON_ERROR));
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $response = $kernel->handle($request);
    echo json_encode(['status'=>$response->getStatusCode(),'creates'=>$creates,'gets'=>$gets]).PHP_EOL;
    $kernel->terminate($request,$response);
} catch (Throwable $error) {
    echo json_encode(['error_class'=>get_class($error)]).PHP_EOL;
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
            DB::purge('qris_blocker');
            foreach ($streams as $stream) {
                $stream->close();
            }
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
    expect($blocked)->toHaveCount(2, 'Two independent MySQL connections must reach the held canonical guard');
    $statuses = array_column($responses, 'status');
    sort($statuses);
    expect(Payment::count())->toBe(1);
    if ($scenario === 'finalizers') {
        expect($statuses)->toBe([200, 200]);
        expect(CashTransaction::count())->toBe(1);
        expect($order->fresh()->status)->toBe('completed');
        expect(array_sum(array_column($responses, 'creates')))->toBe(0);
        expect(array_sum(array_column($responses, 'gets')))->toBe(2);
    } elseif ($scenario === 'cash race') {
        expect($statuses)->toBe([201, 409]);
        $cashWon = Payment::sole()->status === 'success';
        expect(CashTransaction::count())->toBe($cashWon ? 1 : 0);
        expect(array_sum(array_column($responses, 'creates')))->toBe($cashWon ? 0 : 1);
    } else {
        expect($statuses)->toBeIn([[200, 201], [201, 202]]);
        expect(CashTransaction::count())->toBe(0);
        expect(array_sum(array_column($responses, 'creates')))->toBe(1);
    }
})->with(['duplicate initiation', 'cash race', 'finalizers'])->with(['dine_in', 'takeaway']);
