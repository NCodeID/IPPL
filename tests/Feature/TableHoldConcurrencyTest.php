<?php

use App\Models\Order;
use App\Models\Table;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(DatabaseMigrations::class);

/**
 * Two independent HTTP processes must both wait on the same real MySQL row lock.
 *
 * @param  list<Table>  $tables
 * @param  array<int, array{path: string, auth: string, body: array<string, mixed>}>  $requests
 * @return array<int, array{status: int, hold_token: ?string, cache_reads: int}>
 */
function tableHoldCompetingRequests(array $tables, array $requests, bool $cacheBarrier = false): array
{
    config(['database.connections.hold_blocker' => config('database.connections.mysql')]);
    $blocker = DB::connection('hold_blocker');
    $blocker->beginTransaction();
    $blocker->table('tables')->whereIn('id', array_map(fn (Table $table): int => $table->id, $tables))->orderBy('id')->lockForUpdate()->get();
    $script = <<<'PHP'
require 'vendor/autoload.php';
try {
    $xml = (new PHPUnit\TextUI\XmlConfiguration\Loader)->load(getcwd().'/phpunit.xml');
    (new PHPUnit\TextUI\Configuration\PhpHandler)->handle($xml->php());
    require 'tests/bootstrap.php';
    $app = require 'bootstrap/app.php';
    $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
    $db = $app->make('db')->connection();
    if ($db->getDatabaseName() !== 'pos_runner_test' || $db->getConfig('host') !== '127.0.0.1' || ! $app->environment('testing')) {
        throw new RuntimeException('Unsafe test target');
    }
    echo 'READY:'.$db->scalar('SELECT CONNECTION_ID()').PHP_EOL;
    flush();
    $input = json_decode(fgets(STDIN), true, flags: JSON_THROW_ON_ERROR);
    $cacheReads = 0;
    $db->listen(function (Illuminate\Database\Events\QueryExecuted $query) use ($input, &$cacheReads): void {
        if (str_contains($query->sql, 'from `cache`') && str_contains($query->sql, 'for update')) {
            $cacheReads++;
            if (($input['cache_barrier'] ?? false) && $cacheReads === 1) {
                echo 'CACHE_READ'.PHP_EOL;
                flush();
                fgets(STDIN);
            }
        }
    });
    $request = Illuminate\Http\Request::create($input['path'], 'POST', [], [], [], [
        'HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer '.$input['auth'],
    ], json_encode($input['body'], JSON_THROW_ON_ERROR));
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $response = $kernel->handle($request);
    $body = json_decode($response->getContent(), true);
    echo json_encode(['status' => $response->getStatusCode(), 'hold_token' => $body['data']['hold_token'] ?? null, 'cache_reads' => $cacheReads]).PHP_EOL;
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
        foreach ($requests as $request) {
            $process = new Process([PHP_BINARY, '-r', $script], base_path());
            $stream = new InputStream;
            $stream->write(json_encode([...$request, 'cache_barrier' => $cacheBarrier], JSON_THROW_ON_ERROR)."\n");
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
            if (count($ids) === 2) {
                $queries = DB::select('SELECT ID, INFO FROM information_schema.PROCESSLIST WHERE ID IN (?, ?)', $ids);
                $blocked = array_filter($queries, fn (object $query): bool => str_contains(strtolower($query->INFO ?? ''), 'from `tables`') && str_contains(strtolower($query->INFO ?? ''), 'for update'));
            }
            if (count($blocked) === 2 || ! array_filter($processes, fn (Process $process): bool => $process->isRunning())) {
                break;
            }
            usleep(20000);
        } while (microtime(true) < $deadline);
    } finally {
        $blocker->rollBack();
        DB::purge('hold_blocker');
    }

    $cacheReaders = [];
    try {
        if ($cacheBarrier) {
            $deadline = microtime(true) + 10;
            do {
                $cacheReaders = array_filter($processes, fn (Process $process): bool => str_contains($process->getOutput(), 'CACHE_READ'));
                if (count($cacheReaders) === 2 || ! array_filter($processes, fn (Process $process): bool => $process->isRunning())) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
        }
    } finally {
        foreach ($streams as $index => $stream) {
            $stream->write("GO\n");
            $stream->close();
            $processes[$index]->getOutput();
        }
    }

    $deadline = microtime(true) + 20;
    while (array_filter($processes, fn (Process $process): bool => $process->isRunning()) && microtime(true) < $deadline) {
        foreach ($processes as $process) {
            $process->getOutput();
        }
        usleep(20000);
    }
    $results = [];
    try {
        foreach ($processes as $process) {
            expect($process->wait())->toBe(0, $process->getErrorOutput());
            $lines = array_values(array_filter(explode("\n", trim($process->getOutput()))));
            $results[] = json_decode(end($lines), true, flags: JSON_THROW_ON_ERROR);
        }
    } finally {
        foreach ($processes as $process) {
            if ($process->isRunning()) {
                $process->stop();
            }
        }
    }
    expect($blocked)->toHaveCount(2, 'Both independent connections must reach the held Table row lock');
    if ($cacheBarrier) {
        expect($cacheReaders)->toHaveCount(2, 'Both transactions must hold cache gap locks before competing inserts');
    }

    return $results;
}

test('simultaneous runner and cashier instances can acquire only one lease', function (string $role, string $otherRole, bool $sameOwner) {
    $runner = tableHoldUser($role);
    $other = $sameOwner ? $runner : tableHoldUser($otherRole);
    $table = tableHoldTable();
    $responses = tableHoldCompetingRequests([$table], [
        ['path' => "/api/tables/{$table->id}/hold", 'auth' => $runner->createToken('first instance')->plainTextToken, 'body' => []],
        ['path' => "/api/tables/{$table->id}/hold", 'auth' => $other->createToken('second instance')->plainTextToken, 'body' => []],
    ]);
    $statuses = array_column($responses, 'status');
    sort($statuses);
    expect($statuses)->toBe([201, 409]);
    expect(DB::table('cache')->count())->toBe(1);
    expect(Order::count())->toBe(0);
})->with([
    'different runners' => ['runner', 'runner', false],
    'same runner different instances' => ['runner', 'runner', true],
    'runner and cashier' => ['runner', 'kasir', false],
    'cashier and runner' => ['kasir', 'runner', false],
    'different cashiers' => ['kasir', 'kasir', false],
    'same cashier different instances' => ['kasir', 'kasir', true],
]);

test('simultaneous submissions consume one hold and reserve stock once', function (string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product, $ingredient] = tableHoldMenu();
    $holdToken = $this->actingAs($runner, 'sanctum')->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $auth = $runner->createToken('submitting instance')->plainTextToken;
    $request = ['path' => '/api/orders', 'auth' => $auth, 'body' => [...tableHoldOrderPayload($table, $product), 'hold_token' => $holdToken]];
    $responses = tableHoldCompetingRequests([$table], [$request, $request]);
    $statuses = array_column($responses, 'status');
    sort($statuses);

    expect($statuses)->toBe([201, 409]);
    expect(Order::count())->toBe(1);
    expect(DB::table('order_items')->count())->toBe(1);
    expect((string) $ingredient->fresh()->stock)->toBe('9.50');
    expect(DB::table('cache')->count())->toBe(0);
})->with(['runner', 'kasir']);

test('simultaneous holds on different free tables retry real cache gap lock deadlocks', function (string $secondRole) {
    $first = tableHoldUser();
    $second = tableHoldUser($secondRole);
    $firstTable = tableHoldTable(1);
    $secondTable = tableHoldTable(2);
    $responses = tableHoldCompetingRequests([$firstTable, $secondTable], [
        ['path' => "/api/tables/{$firstTable->id}/hold", 'auth' => $first->createToken('first table')->plainTextToken, 'body' => []],
        ['path' => "/api/tables/{$secondTable->id}/hold", 'auth' => $second->createToken('second table')->plainTextToken, 'body' => []],
    ], cacheBarrier: true);

    expect(array_column($responses, 'status'))->toBe([201, 201]);
    expect(max(array_column($responses, 'cache_reads')))->toBeGreaterThan(1);
    expect(DB::table('cache')->count())->toBe(2);
    expect(Order::count())->toBe(0);
})->with(['runner', 'kasir']);
