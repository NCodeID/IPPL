<?php

use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Permission;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

function serveTestOrder(User $creator, ?Table $table = null, string $status = Order::STATUS_READY): Order
{
    return Order::create([
        'order_number' => fake()->unique()->bothify('ORD-SERVE-########'),
        'runner_id' => $creator->id,
        'table_id' => $table?->id,
        'customer_name' => 'Budi',
        'order_type' => $table === null ? 'takeaway' : 'dine_in',
        'status' => $status,
        'note' => 'Tanpa pedas',
        'subtotal' => 25000,
        'discount' => 0,
        'tax' => 0,
    ]);
}

test('authorized runner serves ready orders regardless of creator or order type without unrelated mutations', function (string $creatorRole, bool $dineIn) {
    $runner = tableHoldUser();
    $creator = $creatorRole === 'self' ? $runner : tableHoldUser($creatorRole);
    $cashier = $creatorRole === 'kasir' ? $creator : tableHoldUser('kasir');
    $chef = tableHoldUser('dapur');
    $table = $dineIn ? tableHoldTable() : null;
    [$product, $ingredient] = tableHoldMenu();
    $order = serveTestOrder($creator, $table);
    $order->update(['chef_id' => $chef->id]);
    $order->items()->create(['product_id' => $product->id, 'unit_price' => 25000, 'quantity' => 1]);
    $method = PaymentMethod::create(['name' => 'Cash', 'type' => 'cash', 'is_active' => true]);
    Payment::create([
        'order_id' => $order->id, 'payment_method_id' => $method->id,
        'cashier_id' => $cashier->id, 'amount' => 25000, 'status' => 'pending',
        'payment_reference' => 'SERVE-'.$order->id,
    ]);
    $before = $order->fresh()->getAttributes();
    $stockBefore = $ingredient->fresh()->getAttributes();
    $itemsBefore = DB::table('order_items')->orderBy('id')->get()->toJson();
    $paymentsBefore = DB::table('payments')->orderBy('id')->get()->toJson();
    $this->travel(2)->seconds();

    $this->actingAs($runner, 'sanctum')->postJson("/api/orders/{$order->id}/serve")
        ->assertOk()->assertExactJson(['data' => ['id' => $order->id, 'status' => 'served']]);

    $expected = $before;
    $expected['status'] = 'served';
    expect($order->fresh()->getAttributes())->toBe($expected);
    expect($ingredient->fresh()->getAttributes())->toBe($stockBefore);
    expect(DB::table('order_items')->orderBy('id')->get()->toJson())->toBe($itemsBefore);
    expect(DB::table('payments')->orderBy('id')->get()->toJson())->toBe($paymentsBefore);
    if ($table !== null) {
        $this->getJson("/api/tables/{$table->id}")->assertOk()
            ->assertJsonPath('status', 'occupied')->assertJsonPath('active_orders_count', 1);
        $this->getJson('/api/tables/summary')->assertOk()->assertJsonPath('occupied_tables', 1);
    }
    $this->getJson('/api/orders/monitor')->assertOk()
        ->assertJsonCount(0, 'data')->assertJsonPath('counts.total', 0);
    $this->actingAs($cashier, 'sanctum')->getJson('/api/orders/monitor')->assertOk()
        ->assertJsonPath('data.0.id', $order->id)->assertJsonPath('data.0.status', 'served')
        ->assertJsonPath('counts.by_status.served', 1)->assertJsonPath('counts.total', 1);
})->with(['self', 'runner', 'kasir'])->with(['dine in' => true, 'takeaway' => false]);

test('serve rejects guests inactive permissionless and non runner actors', function (string $actor) {
    $creator = tableHoldUser();
    $order = serveTestOrder($creator);
    $before = $order->fresh()->getAttributes();
    if ($actor !== 'guest') {
        $role = in_array($actor, ['inactive', 'permissionless'], true) ? 'runner' : $actor;
        $user = tableHoldUser($role, $actor !== 'inactive');
        if ($actor === 'permissionless') {
            $user->role->permissions()->detach(Permission::where('name', 'manage_orders')->value('id'));
        }
        $this->actingAs($user, 'sanctum');
    }

    $this->postJson("/api/orders/{$order->id}/serve")->assertStatus($actor === 'guest' ? 401 : 403);
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['guest', 'inactive', 'permissionless', 'dapur', 'admin', 'akuntan', 'gudang']);

test('active cashier with manage_orders serves a ready takeaway order regardless of creator', function (string $creatorRole) {
    $cashier = tableHoldUser('kasir');
    $creator = $creatorRole === 'self' ? $cashier : tableHoldUser($creatorRole);
    $order = serveTestOrder($creator);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($cashier, 'sanctum')->postJson("/api/orders/{$order->id}/serve")
        ->assertOk()->assertExactJson(['data' => ['id' => $order->id, 'status' => 'served']]);

    $before['status'] = 'served';
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['self', 'runner']);

test('cashier cannot serve a dine-in order and gets 403 whatever its status', function (string $status) {
    $order = serveTestOrder(tableHoldUser(), tableHoldTable(), $status);
    $before = $order->fresh()->getAttributes();

    $this->actingAs(tableHoldUser('kasir'), 'sanctum')->postJson("/api/orders/{$order->id}/serve")->assertForbidden();
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['ready', 'pending', 'served']);

test('cashier takeaway serve keeps the ready-only status rule with 409', function (string $status) {
    $cashier = tableHoldUser('kasir');
    $order = serveTestOrder($cashier, status: $status);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($cashier, 'sanctum')->postJson("/api/orders/{$order->id}/serve")->assertConflict();
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['pending', 'cooking', 'served', 'completed', 'cancelled']);

test('inactive or permissionless cashier cannot serve a takeaway order', function (bool $active) {
    $order = serveTestOrder(tableHoldUser());
    $cashier = tableHoldUser('kasir', $active);
    if ($active) {
        $cashier->role->permissions()->detach(Permission::where('name', 'manage_orders')->value('id'));
    }
    $before = $order->fresh()->getAttributes();

    $this->actingAs($cashier, 'sanctum')->postJson("/api/orders/{$order->id}/serve")->assertForbidden();
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['inactive' => false, 'permissionless' => true]);

test('only ready orders can be served even when client supplies a different status', function (string $status) {
    $runner = tableHoldUser();
    $order = serveTestOrder($runner, status: $status);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($runner, 'sanctum')->postJson("/api/orders/{$order->id}/serve", ['status' => 'ready'])->assertConflict();
    expect($order->fresh()->getAttributes())->toBe($before);
})->with(['pending', 'cooking', 'served', 'completed', 'cancelled']);

test('serving a missing order returns not found', function () {
    $this->actingAs(tableHoldUser(), 'sanctum')->postJson('/api/orders/999999/serve')->assertNotFound();
    expect(Order::count())->toBe(0);
});

test('serve ignores client supplied status and unrelated order fields', function () {
    $runner = tableHoldUser();
    $order = serveTestOrder(tableHoldUser('kasir'));
    $before = $order->fresh()->getAttributes();

    $this->actingAs($runner, 'sanctum')->postJson("/api/orders/{$order->id}/serve", [
        'status' => 'completed', 'runner_id' => $runner->id, 'chef_id' => $runner->id,
        'customer_name' => 'FORGED', 'note' => 'FORGED', 'subtotal' => 1, 'tax' => 1, 'items' => [],
    ])->assertOk()->assertJsonPath('data.status', 'served');

    $before['status'] = 'served';
    expect($order->fresh()->getAttributes())->toBe($before);
});

test('repeating a serve request returns conflict without further mutation', function () {
    $runner = tableHoldUser();
    $order = serveTestOrder($runner);
    $this->actingAs($runner, 'sanctum')->postJson("/api/orders/{$order->id}/serve")->assertOk();
    $served = $order->fresh()->getAttributes();
    $this->travel(2)->seconds();

    $this->postJson("/api/orders/{$order->id}/serve")->assertConflict();
    expect($order->fresh()->getAttributes())->toBe($served);
});
