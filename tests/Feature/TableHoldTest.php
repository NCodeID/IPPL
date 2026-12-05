<?php

use App\Models\Order;
use App\Models\Permission;
use App\Models\Table;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

test('runner or cashier acquires a ten minute hold without persisting draft contents or a plaintext token', function (string $role) {
    $this->travelTo(now()->startOfSecond());
    $runner = tableHoldUser($role);
    $table = tableHoldTable();

    $response = $this->actingAs($runner, 'sanctum')->postJson("/api/tables/{$table->id}/hold", [
        'customer_name' => 'Not a backend draft', 'items' => [['product_id' => 999]],
    ])->assertCreated();
    $token = $response->json('data.hold_token');

    expect($token)->toMatch('/^[a-f0-9]{64}$/');
    expect($response->json('data.expires_at'))->toBe(now()->addMinutes(10)->toISOString());
    expect(Order::count())->toBe(0);
    expect(DB::table('order_items')->count())->toBe(0);
    $row = DB::table('cache')->sole();
    expect($row->value)->not->toContain($token)->not->toContain('Not a backend draft');
    $metadata = unserialize($row->value, ['allowed_classes' => false]);
    expect($metadata)->toBe([
        'owner_id' => $runner->id, 'token_hash' => hash('sha256', $token), 'expires_at' => now()->addMinutes(10)->timestamp,
    ]);
})->with(['runner', 'kasir']);

test('renewal extends expiry by ten minutes and release restores availability', function (string $role) {
    $this->travelTo(now()->startOfSecond());
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $this->travel(2)->minutes();

    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])
        ->assertOk()->assertJsonPath('data.expires_at', now()->addMinutes(10)->toISOString())
        ->assertJsonMissingPath('data.hold_token');
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertOk();
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertNoContent();
    $this->getJson("/api/tables/{$table->id}")->assertOk()->assertJsonPath('status', 'available');
    expect(DB::table('cache')->count())->toBe(0);
})->with(['runner', 'kasir']);

test('an expired or lost hold cannot renew release or submit and must be reacquired', function (bool $lost, string $role) {
    $this->freezeTime();
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    if ($lost) {
        Cache::store('database')->flush();
    } else {
        $this->travel(10)->minutes();
    }

    $this->getJson('/api/tables/summary')->assertJsonPath('available_tables', 1);
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertConflict();
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertConflict();
    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])->assertConflict();
    $replacement = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    expect($replacement)->not->toBe($token);
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertConflict();
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $replacement])->assertOk();
})->with(['expired' => false, 'cache loss' => true])->with(['runner', 'kasir']);

test('acquisition rejects inactive and occupied tables without replacing occupancy', function (string $state, string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable(active: $state !== 'inactive');
    if ($state !== 'inactive') {
        Order::create(['order_number' => 'BUSY', 'runner_id' => $runner->id, 'table_id' => $table->id, 'customer_name' => 'Budi', 'status' => $state]);
    }

    $this->actingAs($runner, 'sanctum')->postJson("/api/tables/{$table->id}/hold")->assertConflict();
    expect(DB::table('cache')->count())->toBe(0);
})->with(['inactive', 'pending', 'cooking', 'ready', 'served'])->with(['runner', 'kasir']);

test('all hold mutations require an authenticated active runner or cashier and both permissions', function (string $actor, string $role, string $method) {
    $table = tableHoldTable();
    if ($actor !== 'guest') {
        $user = tableHoldUser($role, $actor !== 'inactive');
        if (in_array($actor, ['manage_orders', 'view_tables'], true)) {
            $user->role->permissions()->detach(Permission::where('name', $actor)->value('id'));
        }
        $this->actingAs($user, 'sanctum');
    }

    $this->json($method, "/api/tables/{$table->id}/hold", ['hold_token' => str_repeat('a', 64)])
        ->assertStatus($actor === 'guest' ? 401 : 403);
})->with([
    'guest' => ['guest', 'runner'],
    'inactive runner' => ['inactive', 'runner'],
    'inactive cashier' => ['inactive', 'kasir'],
    'admin' => ['admin', 'admin'],
    'runner missing orders' => ['manage_orders', 'runner'],
    'runner missing tables' => ['view_tables', 'runner'],
    'cashier missing orders' => ['manage_orders', 'kasir'],
    'cashier missing tables' => ['view_tables', 'kasir'],
])->with(['POST', 'PATCH', 'DELETE']);

test('another owner or instance cannot acquire replace renew release or consume a live hold', function (string $role, string $otherRole, bool $sameOwner) {
    $runner = tableHoldUser($role);
    $other = $sameOwner ? $runner : tableHoldUser($otherRole);
    $table = tableHoldTable();
    [$product] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $this->actingAs($other, 'sanctum');
    $badToken = $sameOwner ? str_repeat('b', 64) : $token;

    $this->postJson("/api/tables/{$table->id}/hold")->assertConflict();
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $badToken])->assertConflict();
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $badToken])->assertConflict();
    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $badToken])->assertConflict();
    $this->actingAs($runner, 'sanctum')->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertOk();
    expect(Order::count())->toBe(0);
})->with([
    'other runner' => ['runner', 'runner', false],
    'same runner different instance' => ['runner', 'runner', true],
    'cashier attacking runner' => ['runner', 'kasir', false],
    'runner attacking cashier' => ['kasir', 'runner', false],
    'other cashier' => ['kasir', 'kasir', false],
    'same cashier different instance' => ['kasir', 'kasir', true],
]);

test('renew and release validate their token input', function (string $method) {
    $runner = tableHoldUser();
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum')->json($method, "/api/tables/{$table->id}/hold", [])
        ->assertUnprocessable()->assertJsonValidationErrors('hold_token');
})->with(['PATCH', 'DELETE']);

test('held tables participate in filters counts pagination and detail without leaking metadata', function () {
    $runner = tableHoldUser();
    $held = tableHoldTable(1);
    tableHoldTable(2);
    $busy = tableHoldTable(3);
    tableHoldTable(4);
    Order::create(['order_number' => 'PROCESSING', 'runner_id' => $runner->id, 'table_id' => $busy->id, 'customer_name' => 'Budi', 'status' => 'ready']);
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$held->id}/hold")->assertCreated()->json('data.hold_token');

    $this->getJson('/api/tables/summary')->assertOk()->assertExactJson([
        'total_tables' => 4, 'occupied_tables' => 2, 'available_tables' => 2, 'data_integrity_issues' => 0,
    ]);
    $occupied = $this->getJson('/api/tables?status=occupied&per_page=1')->assertOk()
        ->assertJsonPath('meta.total', 2)->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('data.0.id', $held->id)->assertJsonPath('data.0.status', 'occupied')
        ->assertJsonPath('data.0.display_status', 'occupied')->assertJsonPath('data.0.order', null)
        ->assertJsonPath('data.0.customer_name', null)->assertJsonPath('data.0.active_orders_count', 0);
    expect($occupied->getContent())->not->toContain($token)->not->toContain('token_hash')->not->toContain('owner_id');
    $this->getJson('/api/tables?status=occupied&per_page=1&page=2')->assertJsonPath('data.0.id', $busy->id)->assertJsonPath('data.0.status', 'processing');
    $this->getJson('/api/tables?status=available&per_page=1')->assertJsonPath('meta.total', 2)->assertJsonPath('data.0.number', 2);
    $this->getJson('/api/tables?status=processing')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $busy->id);
    $detail = $this->getJson("/api/tables/{$held->id}")->assertOk()->assertJsonPath('status', 'occupied')->assertJsonPath('order', null);
    expect($detail->getContent())->not->toContain($token)->not->toContain('token_hash')->not->toContain('owner_id');
    expect(Table::query()->occupied()->count())->toBe(2);
    expect(Table::query()->available()->count())->toBe(2);
    expect($held->fresh()->status)->toBe('occupied');
});

test('runner or cashier dine in creation requires a matching hold and consumes it with the real order', function (string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product, $ingredient] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    $this->postJson('/api/orders', tableHoldOrderPayload($table, $product))->assertConflict();
    expect(Order::count())->toBe(0);
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');

    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])
        ->assertCreated()->assertJsonPath('data.status', 'pending');
    expect(Order::count())->toBe(1);
    expect((string) $ingredient->fresh()->stock)->toBe('9.50');
    expect(DB::table('cache')->count())->toBe(0);
    $this->getJson("/api/tables/{$table->id}")->assertJsonPath('status', 'processing');
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertConflict();
})->with(['runner', 'kasir']);

test('other authorized roles cannot bypass a live hold but retain unheld creation eligibility', function (string $role) {
    $runner = tableHoldUser();
    $actor = tableHoldUser($role);
    $table = tableHoldTable();
    [$product] = tableHoldMenu();
    $token = $this->actingAs($runner, 'sanctum')->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders', tableHoldOrderPayload($table, $product))->assertConflict();
    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])->assertConflict();
    $this->actingAs($runner, 'sanctum')->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertNoContent();
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders', tableHoldOrderPayload($table, $product))->assertCreated();
})->with(['admin']);

test('stock failure preserves a live hold for a subsequent valid submission', function (string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product, $ingredient] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $ingredient->update(['stock' => '0.00']);
    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])->assertUnprocessable();
    expect(Order::count())->toBe(0);
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertOk();
    $ingredient->update(['stock' => '10.00']);
    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])->assertCreated();
    expect((string) $ingredient->fresh()->stock)->toBe('9.50');
})->with(['runner', 'kasir']);

test('a cache delete failure rolls back the real order stock and hold deletion together', function (string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product, $ingredient] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $injected = false;
    DB::listen(function (QueryExecuted $query) use (&$injected): void {
        if (! $injected && str_starts_with($query->sql, 'delete from `cache`')) {
            $injected = true;
            throw new RuntimeException('Injected cache failure after SQL delete');
        }
    });

    $this->postJson('/api/orders', [...tableHoldOrderPayload($table, $product), 'hold_token' => $token])->assertStatus(503);
    expect($injected)->toBeTrue();
    expect(Order::count())->toBe(0);
    expect(DB::table('order_items')->count())->toBe(0);
    expect((string) $ingredient->fresh()->stock)->toBe('10.00');
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertOk();
})->with(['runner', 'kasir']);

test('cache failure rejects table decisions and dine in creation while takeaway remains independent', function (string $role) {
    $runner = tableHoldUser($role);
    $table = tableHoldTable();
    [$product] = tableHoldMenu();
    $this->actingAs($runner, 'sanctum');
    Cache::shouldReceive('store')->with('database')->andThrow(new RuntimeException('Cache unavailable'));

    $this->postJson("/api/tables/{$table->id}/hold")->assertStatus(503);
    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => str_repeat('a', 64)])->assertStatus(503);
    $this->deleteJson("/api/tables/{$table->id}/hold", ['hold_token' => str_repeat('a', 64)])->assertStatus(503);
    $this->getJson('/api/tables')->assertStatus(503);
    $this->getJson('/api/tables/summary')->assertStatus(503);
    $this->getJson("/api/tables/{$table->id}")->assertStatus(503);
    $this->postJson('/api/orders', tableHoldOrderPayload($table, $product))->assertStatus(503);
    $payload = tableHoldOrderPayload($table, $product);
    unset($payload['table_id']);
    $payload['order_type'] = 'takeaway';
    $this->postJson('/api/orders', $payload)->assertCreated();
})->with(['runner', 'kasir']);

test('cache write failure rolls back acquisition or renewal without changing the previous lease', function (bool $renew) {
    $this->travelTo(now()->startOfSecond());
    $runner = tableHoldUser();
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum');
    $token = $renew ? $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token') : null;
    $before = DB::table('cache')->first();
    $this->travel(2)->minutes();
    $injected = false;
    DB::listen(function (QueryExecuted $query) use (&$injected): void {
        if (! $injected && str_starts_with($query->sql, 'insert into `cache`')) {
            $injected = true;
            throw new RuntimeException('Injected cache failure after SQL upsert');
        }
    });

    $this->json($renew ? 'PATCH' : 'POST', "/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertStatus(503);
    expect($injected)->toBeTrue();
    expect(DB::table('cache')->first())->toEqual($before);
})->with(['acquire' => false, 'renew' => true]);

test('a separate cache connection fails closed even when it points at the same test database', function () {
    $runner = tableHoldUser();
    $table = tableHoldTable();
    config(['database.connections.hold_other' => config('database.connections.mysql'), 'cache.stores.database.connection' => 'hold_other']);
    app('cache')->purge('database');

    $this->actingAs($runner, 'sanctum')->postJson("/api/tables/{$table->id}/hold")->assertStatus(503);
    expect(DB::table('cache')->count())->toBe(0);
});

test('corrupt live hold metadata fails closed instead of making the table available', function () {
    $runner = tableHoldUser();
    $table = tableHoldTable();
    [$product] = tableHoldMenu();
    Cache::store('database')->put('table-hold:'.$table->id, ['invalid' => true], 600);
    $this->actingAs($runner, 'sanctum');

    $this->postJson("/api/tables/{$table->id}/hold")->assertStatus(503);
    $this->getJson('/api/tables?status=available')->assertStatus(503);
    $this->getJson('/api/tables/summary')->assertStatus(503);
    $this->getJson("/api/tables/{$table->id}")->assertStatus(503);
    $this->postJson('/api/orders', tableHoldOrderPayload($table, $product))->assertStatus(503);
    expect(Order::count())->toBe(0);
});

test('renewal rejects a lease that expires while its authoritative cache read is waiting', function () {
    $this->travelTo(now()->startOfSecond());
    $runner = tableHoldUser();
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum');
    $token = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $this->travel(599)->seconds();
    $advanced = false;
    DB::listen(function (QueryExecuted $query) use (&$advanced): void {
        if (! $advanced && str_contains($query->sql, 'from `cache`') && str_contains($query->sql, 'for update')) {
            $advanced = true;
            $this->travel(2)->seconds();
        }
    });

    $this->patchJson("/api/tables/{$table->id}/hold", ['hold_token' => $token])->assertConflict();
    expect($advanced)->toBeTrue();
    $this->getJson('/api/tables/summary')->assertJsonPath('available_tables', 1);
});
