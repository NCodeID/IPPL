<?php

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(DatabaseMigrations::class);

test('independent kitchen requests race on the same row and only one transition wins', function (string $action) {
    $creator = tableHoldUser('kasir');
    $first = tableHoldUser('dapur');
    $second = tableHoldUser('dapur');
    $originalChef = $action === 'ready' ? tableHoldUser('dapur')->id : null;
    $order = Order::create([
        'order_number' => 'KTN-RACE', 'runner_id' => $creator->id, 'chef_id' => $originalChef,
        'customer_name' => 'Budi', 'order_type' => 'takeaway',
        'status' => $action === 'accept' ? 'pending' : 'cooking',
    ]);
    $requests = array_map(fn (User $user): array => [
        'path' => "/api/kitchen/orders/{$order->id}/{$action}", 'auth' => $user->createToken('kitchen race')->plainTextToken,
    ], [$first, $second]);
    $before = $order->fresh()->getAttributes();
    config(['database.connections.kitchen_blocker' => config('database.connections.mysql')]);
    $blocker = DB::connection('kitchen_blocker');
    $blocker->beginTransaction();
    $blocker->table('orders')->where('id', $order->id)->lockForUpdate()->first();
    $script = <<<'PHP'
require 'vendor/autoload.php';
try {
    $xml = (new PHPUnit\TextUI\XmlConfiguration\Loader)->load(getcwd().'/phpunit.xml');
    (new PHPUnit\TextUI\Configuration\PhpHandler)->handle($xml->php());
    require 'tests/bootstrap.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    $db = $app->make('db')->connection();
    if (!$app->environment('testing') || $db->getDatabaseName() !== 'pos_runner_test' || $db->getConfig('host') !== '127.0.0.1'
        || (int) $db->getConfig('port') !== 3306 || $db->getConfig('url') || $db->getConfig('unix_socket') || $app->configurationIsCached()) {
        throw new RuntimeException('Unsafe test target');
    }
    echo 'READY:'.$db->scalar('SELECT CONNECTION_ID()').PHP_EOL;
    flush();
    $input = json_decode(fgets(STDIN), true, flags: JSON_THROW_ON_ERROR);
    $request = Illuminate\Http\Request::create($input['path'], 'POST', [], [], [], [
        'HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer '.$input['auth'],
    ], '{}');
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
                $process = new Process([PHP_BINARY, '-r', $script], base_path());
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
                    $blocked = array_filter($queries, function (object $query): bool {
                        $sql = strtolower($query->INFO ?? '');

                        return str_contains($sql, 'update `orders`') || (str_contains($sql, 'from `orders`') && str_contains($sql, 'for update'));
                    });
                }
                if (count($blocked) === 2 || ! array_filter($processes, fn (Process $process): bool => $process->isRunning())) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
        } finally {
            $blocker->rollBack();
            DB::purge('kitchen_blocker');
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
    expect($blocked)->toHaveCount(2, 'Both independent connections must reach the held order row guard');
    $statuses = array_column($responses, 'status');
    sort($statuses);
    expect($statuses)->toBe([200, 409]);
    $winner = $responses[0]['status'] === 200 ? 0 : 1;
    $expectedChef = $originalChef ?? [$first->id, $second->id][$winner];
    $expectedStatus = $action === 'accept' ? 'cooking' : 'ready';
    expect($responses[$winner]['data'])->toBe(['id' => $order->id, 'status' => $expectedStatus, 'chef_id' => $expectedChef]);
    expect($order->fresh()->getAttributes())->toBe(array_replace($before, ['status' => $expectedStatus, 'chef_id' => $expectedChef]));
})->with(['accept', 'ready']);
