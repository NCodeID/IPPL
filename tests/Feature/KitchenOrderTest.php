<?php

use App\Models\Order;
use App\Models\Permission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

function kitchenOrder(User $creator, array $attributes = []): Order
{
    return Order::create(array_replace([
        'order_number' => fake()->unique()->bothify('KTN-########'),
        'runner_id' => $creator->id,
        'customer_name' => 'Pelanggan dapur',
        'order_type' => 'takeaway',
        'status' => 'pending',
        'note' => 'Tanpa pedas',
        'subtotal' => 25000,
    ], $attributes));
}

test('kitchen queue pages both live statuses and order types oldest first without leaking financial fields', function () {
    $this->freezeSecond();
    $chef = tableHoldUser('dapur');
    $runner = tableHoldUser();
    $cashier = tableHoldUser('kasir');
    [$product] = tableHoldMenu();
    $table = tableHoldTable(12);
    $dineIn = ['order_type' => 'dine_in', 'table_id' => $table->id];

    $pendingDine = kitchenOrder($runner, $dineIn);
    $pendingTakeaway = kitchenOrder($cashier);
    $cookingDine = kitchenOrder($cashier, $dineIn + ['status' => 'cooking', 'chef_id' => $chef->id]);
    $cookingTakeaway = kitchenOrder($runner, ['status' => 'cooking']);
    $cookingTakeaway->forceFill(['created_at' => now()->subMinute()])->save();
    foreach ([$pendingDine, $pendingTakeaway, $cookingDine, $cookingTakeaway] as $order) {
        $order->items()->create(['product_id' => $product->id, 'unit_price' => 25000, 'quantity' => 1]);
    }
    foreach (['ready', 'served', 'completed', 'cancelled'] as $status) {
        kitchenOrder($runner, ['status' => $status]);
    }
    // Order display still uses the retained product identity after the item leaves the menu.
    $product->update(['is_active' => false]);

    $this->actingAs($chef, 'sanctum');
    $this->getJson('/api/kitchen/orders?per_page=2')->assertOk()->assertJsonPath('meta.total', 4)
        ->assertJsonPath('meta.per_page', 2)->assertJsonPath('meta.current_page', 1)
        ->assertJsonPath('counts', ['total' => 4, 'by_status' => ['pending' => 2, 'cooking' => 2]])
        ->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', $cookingTakeaway->id)
        ->assertJsonPath('data.0.table', null)
        ->assertJsonPath('data.1', [
            'id' => $pendingDine->id,
            'order_number' => $pendingDine->order_number,
            'customer_name' => 'Pelanggan dapur',
            'order_type' => 'dine_in',
            'status' => 'pending',
            'created_at' => $pendingDine->created_at->toISOString(),
            'note' => 'Tanpa pedas',
            'chef_id' => null,
            'table' => ['id' => $table->id, 'number' => 12],
            'items' => [['product' => ['id' => $product->id, 'name' => $product->name], 'quantity' => 1]],
        ]);

    $this->getJson('/api/kitchen/orders?per_page=2&page=2')->assertOk()
        ->assertJsonPath('counts', ['total' => 4, 'by_status' => ['pending' => 2, 'cooking' => 2]])
        ->assertJsonPath('meta.current_page', 2)->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $pendingTakeaway->id)->assertJsonPath('data.0.table', null)
        ->assertJsonPath('data.1.id', $cookingDine->id)->assertJsonPath('data.1.chef_id', $chef->id);

    // Both page sizes have table, product and item relations to fetch.
    DB::enableQueryLog();
    try {
        $this->getJson('/api/kitchen/orders?per_page=2')->assertOk();
        $small = count(DB::getQueryLog());
        DB::flushQueryLog();
        $this->getJson('/api/kitchen/orders')->assertOk()->assertJsonPath('meta.per_page', 15);
        expect(DB::getQueryLog())->toHaveCount($small);
    } finally {
        DB::disableQueryLog();
        DB::flushQueryLog();
    }
});

test('empty kitchen queue returns both zero counts and accepts the page size cap', function () {
    $this->actingAs(tableHoldUser('dapur'), 'sanctum')->getJson('/api/kitchen/orders?per_page=100')
        ->assertOk()->assertJsonPath('meta.per_page', 100)->assertJsonPath('meta.total', 0)
        ->assertJsonPath('counts', ['total' => 0, 'by_status' => ['pending' => 0, 'cooking' => 0]])
        ->assertJsonCount(0, 'data');
});

test('kitchen rejects invalid pagination', function (string $query, string $field) {
    $this->actingAs(tableHoldUser('dapur'), 'sanctum')->getJson('/api/kitchen/orders?'.$query)
        ->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    ['page=0', 'page'], ['page=1.5', 'page'], ['page[]=1', 'page'],
    ['per_page=0', 'per_page'], ['per_page=101', 'per_page'], ['per_page=abc', 'per_page'],
]);

test('kitchen hands a cashier dine-in order to runner without changing first chef or reserved stock', function () {
    $cashier = tableHoldUser('kasir');
    $runner = tableHoldUser();
    $first = tableHoldUser('dapur');
    $second = tableHoldUser('dapur');
    [$product, $ingredient] = tableHoldMenu();
    $table = tableHoldTable();
    $this->actingAs($cashier, 'sanctum');
    $hold = $this->postJson("/api/tables/{$table->id}/hold")->assertCreated()->json('data.hold_token');
    $id = $this->postJson('/api/orders', tableHoldOrderPayload($table, $product) + ['hold_token' => $hold])
        ->assertCreated()->json('data.id');
    $order = Order::findOrFail($id);
    $stock = $ingredient->fresh()->getAttributes();
    expect((string) $ingredient->fresh()->stock)->toBe('9.50');
    $items = $order->items()->get()->toJson();

    $path = "/api/kitchen/orders/{$id}";
    $this->actingAs($first, 'sanctum')->postJson($path.'/accept')
        ->assertOk()->assertExactJson(['data' => ['id' => $id, 'status' => 'cooking', 'chef_id' => $first->id]]);
    $this->actingAs($second, 'sanctum')->postJson($path.'/accept')->assertConflict();
    $this->postJson($path.'/ready')
        ->assertOk()->assertExactJson(['data' => ['id' => $id, 'status' => 'ready', 'chef_id' => $first->id]]);
    $this->postJson($path.'/ready')->assertConflict();
    $this->getJson('/api/kitchen/orders')->assertOk()->assertJsonCount(0, 'data');

    $expected = array_replace($order->getAttributes(), ['status' => 'ready', 'chef_id' => $first->id]);
    expect($order->fresh()->getAttributes())->toBe($expected);
    expect($ingredient->fresh()->getAttributes())->toBe($stock);
    expect($order->items()->get()->toJson())->toBe($items);
    $this->assertDatabaseCount('payments', 0)->assertDatabaseCount('cash_transactions', 0);

    $this->actingAs($runner, 'sanctum')->getJson('/api/orders/monitor?status=ready')->assertOk()
        ->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.status', 'ready');
    $this->getJson("/api/tables/{$table->id}")->assertOk()
        ->assertJsonPath('status', 'processing')->assertJsonPath('display_status', 'occupied')
        ->assertJsonPath('active_orders_count', 1);
    $this->postJson("/api/orders/{$id}/serve")->assertOk();
    expect($order->fresh()->chef_id)->toBe($first->id);
});

test('kitchen transitions reject ineligible states and preserve the row', function (string $status) {
    $chef = tableHoldUser('dapur');
    $order = kitchenOrder(tableHoldUser(), ['status' => $status]);
    $before = $order->fresh()->getAttributes();
    $this->actingAs($chef, 'sanctum');
    foreach (['accept' => 'pending', 'ready' => 'cooking'] as $action => $eligible) {
        if ($status !== $eligible) {
            $this->postJson("/api/kitchen/orders/{$order->id}/{$action}")->assertConflict();
        }
    }
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['pending', 'cooking', 'ready', 'served', 'completed', 'cancelled']);

test('accept refuses an existing pending assignment and ready preserves an unassigned legacy order', function () {
    $chef = tableHoldUser('dapur');
    $assigned = tableHoldUser('dapur');
    $creator = tableHoldUser();
    $pending = kitchenOrder($creator, ['chef_id' => $assigned->id]);
    $legacy = kitchenOrder($creator, ['status' => 'cooking']);
    $this->actingAs($chef, 'sanctum')->postJson("/api/kitchen/orders/{$pending->id}/accept")->assertConflict();
    expect($pending->fresh()->chef_id)->toBe($assigned->id);
    expect($pending->fresh()->status)->toBe('pending');
    $this->postJson("/api/kitchen/orders/{$legacy->id}/ready")->assertOk()
        ->assertExactJson(['data' => ['id' => $legacy->id, 'status' => 'ready', 'chef_id' => null]]);
    expect($legacy->fresh()->chef_id)->toBeNull();
});

test('every kitchen route requires both active kitchen role and manage_orders permission', function (string $actor) {
    $creator = tableHoldUser();
    $pending = kitchenOrder($creator);
    $cooking = kitchenOrder($creator, ['status' => 'cooking']);
    if ($actor !== 'guest') {
        $user = tableHoldUser(in_array($actor, ['inactive', 'permissionless']) ? 'dapur' : $actor, $actor !== 'inactive');
        $permission = Permission::where('name', 'manage_orders')->sole()->id;
        if ($actor === 'permissionless') {
            $user->role->permissions()->detach($permission);
        } else {
            $user->role->permissions()->syncWithoutDetaching([$permission]);
        }
        $this->actingAs($user, 'sanctum');
    }
    $status = $actor === 'guest' ? 401 : 403;
    $this->getJson('/api/kitchen/orders')->assertStatus($status);
    $this->postJson("/api/kitchen/orders/{$pending->id}/accept")->assertStatus($status);
    $this->postJson("/api/kitchen/orders/{$cooking->id}/ready")->assertStatus($status);
    expect($pending->fresh()->status)->toBe('pending');
    expect($cooking->fresh()->status)->toBe('cooking');
})->with(['guest', 'inactive', 'permissionless', 'runner', 'kasir', 'admin', 'gudang', 'akuntan']);

test('kitchen rejects unknown orders and transition payloads', function () {
    $this->actingAs(tableHoldUser('dapur'), 'sanctum');
    foreach (['accept' => 'pending', 'ready' => 'cooking'] as $action => $status) {
        $this->postJson("/api/kitchen/orders/999/{$action}")->assertNotFound();
        $order = kitchenOrder(tableHoldUser(), ['status' => $status]);
        $this->postJson("/api/kitchen/orders/{$order->id}/{$action}", ['status' => 'completed'])->assertUnprocessable();
        expect($order->fresh()->status)->toBe($status);
    }
});
