<?php

use App\Models\Category;
use App\Models\Order;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\PermissionSeeder;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

function billSummarySeed(): void
{
    foreach (['admin', 'akuntan', 'kasir', 'dapur', 'runner', 'gudang'] as $roleName) {
        Role::firstOrCreate(['name' => $roleName]);
    }

    (new PermissionSeeder)->run();
}

function billSummaryUser(string $roleName, string $email): User
{
    return User::create([
        'name' => ucfirst($roleName),
        'email' => $email,
        'password' => 'password',
        'role_id' => Role::where('name', $roleName)->value('id'),
        'is_active' => true,
    ]);
}

function billSummaryOrder(User $runner): array
{
    $category = Category::create(['name' => 'Makanan', 'is_active' => true]);
    $firstProduct = Product::create([
        'category_id' => $category->id,
        'name' => 'Nasi Goreng',
        'price' => 9999,
        'is_available' => true,
        'is_active' => false,
    ]);
    $secondProduct = Product::create([
        'category_id' => $category->id,
        'name' => 'Teh',
        'price' => 9000,
        'is_available' => false,
        'is_active' => false,
    ]);
    $order = Order::create([
        'order_number' => 'ORD-BILL-1',
        'runner_id' => $runner->id,
        'customer_name' => 'Budi',
        'order_type' => 'takeaway',
        'status' => Order::STATUS_SERVED,
        'note' => null,
        'subtotal' => 3500,
        'discount' => 0,
        'tax' => 0,
    ]);
    $order->items()->createMany([
        ['product_id' => $firstProduct->id, 'unit_price' => 1000, 'quantity' => 2],
        ['product_id' => $secondProduct->id, 'unit_price' => 500, 'quantity' => 3],
    ]);

    return [$order, $firstProduct];
}

test('cashier and runner can read historical bill summary without changing order state', function () {
    billSummarySeed();
    $runner = billSummaryUser('runner', 'bill-runner@pos.com');
    $cashier = billSummaryUser('kasir', 'bill-cashier@pos.com');
    [$order, $product] = billSummaryOrder($runner);

    $product->update(['price' => 20000]);

    foreach ([$cashier, $runner] as $user) {
        $this->actingAs($user, 'sanctum')
            ->getJson('/api/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.customer_name', 'Budi')
            ->assertJsonPath('data.order_type', 'takeaway')
            ->assertJsonPath('data.total_menu', 2)
            ->assertJsonPath('data.total_item', 5)
            ->assertJsonPath('data.note', 'Tidak ada')
            ->assertJsonPath('data.items.0.unit_price', 1000)
            ->assertJsonPath('data.items.0.subtotal', 2000)
            ->assertJsonPath('data.bill.subtotal', 3500)
            ->assertJsonPath('data.bill.service_charge', 175)
            ->assertJsonPath('data.bill.tax', 368)
            ->assertJsonPath('data.bill.tax_basis', 'subtotal_plus_service_charge')
            ->assertJsonPath('data.bill.total', 4043);
    }

    expect($order->fresh()->status)->toBe(Order::STATUS_SERVED)
        ->and($order->fresh()->tax)->toBe(0);
});

test('bill summary requires an authenticated user and cashier or runner role', function () {
    billSummarySeed();
    $runner = billSummaryUser('runner', 'bill-guard-runner@pos.com');
    [$order] = billSummaryOrder($runner);
    $warehouse = billSummaryUser('gudang', 'bill-guard-warehouse@pos.com');

    $this->getJson('/api/orders/'.$order->id)->assertUnauthorized();

    $this->actingAs($warehouse, 'sanctum')
        ->getJson('/api/orders/'.$order->id)
        ->assertForbidden();
});

test('order detail rejects inactive or permissionless runners and cashiers', function (string $role, bool $active) {
    billSummarySeed();
    $user = billSummaryUser($role, 'bill-detail-guard@pos.com');
    [$order] = billSummaryOrder($user);
    if (! $active) {
        $user->update(['is_active' => false]);
    } else {
        $user->role->permissions()->detach(Permission::where('name', 'manage_orders')->value('id'));
    }

    $this->actingAs($user, 'sanctum')->getJson('/api/orders/'.$order->id)->assertForbidden();
    expect($order->fresh()->status)->toBe(Order::STATUS_SERVED);
})->with(['runner', 'kasir'])->with(['inactive' => false, 'permissionless' => true]);

test('bill summary returns not found for a missing order', function () {
    billSummarySeed();
    $cashier = billSummaryUser('kasir', 'bill-missing@pos.com');

    $this->actingAs($cashier, 'sanctum')
        ->getJson('/api/orders/999999')
        ->assertNotFound();
});

test('zero discount bill previews use stored prices and independent half up fees for both order types', function (int $subtotal, int $service, int $tax, int $due, string $orderType) {
    billSummarySeed();
    $cashier = billSummaryUser('kasir', 'pricing-cashier@pos.com');
    $category = Category::create(['name' => 'Pricing menu', 'is_active' => true]);
    $product = Product::create(['category_id' => $category->id, 'name' => 'Pricing dish', 'price' => $subtotal]);
    $order = Order::create([
        'order_number' => 'ORD-PRICING', 'runner_id' => $cashier->id,
        'customer_name' => 'Budi', 'order_type' => $orderType,
        'table_id' => $orderType === 'dine_in' ? tableHoldTable()->id : null,
        'status' => Order::STATUS_SERVED, 'subtotal' => $subtotal,
        'discount' => 0, 'tax' => 0,
    ]);
    $order->items()->create(['product_id' => $product->id, 'unit_price' => $subtotal, 'quantity' => 1]);
    $product->update(['price' => $subtotal + 500]);

    $this->actingAs($cashier, 'sanctum')
        ->getJson('/api/orders/'.$order->id.'?discount=999&service_charge=999&tax=999&total=1')
        ->assertOk()->assertExactJson(['data' => [
            'id' => $order->id, 'customer_name' => 'Budi', 'order_number' => 'ORD-PRICING',
            'order_type' => $orderType === 'dine_in' ? 'dine in' : 'takeaway',
            'total_menu' => 1, 'total_item' => 1, 'note' => 'Tidak ada',
            'items' => [['menu_name' => 'Pricing dish', 'unit_price' => $subtotal, 'quantity' => 1, 'subtotal' => $subtotal]],
            'bill' => [
                'subtotal' => $subtotal, 'discount' => 0, 'service_charge' => $service,
                'service_rate' => 5, 'tax' => $tax, 'tax_rate' => 10,
                'tax_basis' => 'subtotal_plus_service_charge', 'total' => $due,
            ],
        ]]);

    $this->assertDatabaseHas('orders', ['id' => $order->id, 'service_charge' => 0, 'tax' => 0, 'total' => $subtotal]);
    $this->assertDatabaseCount('payments', 0);
})->with([
    'zero' => [0, 0, 0, 0],
    'below tax half' => [4, 0, 0, 4],
    'tax half' => [5, 0, 1, 6],
    'below service half' => [9, 0, 1, 10],
    'service half' => [10, 1, 1, 12],
    'tax half on subtotal plus service' => [14, 1, 2, 17],
    'next tax half' => [15, 1, 2, 18],
    'below next service half' => [29, 1, 3, 33],
    'next service half' => [30, 2, 3, 35],
    'small approved bill' => [3500, 175, 368, 4043],
    'approved design bill' => [160000, 8000, 16800, 184800],
])->with(['dine_in', 'takeaway']);

test('bill polling by runner and cashier performs only reads and preserves financial inventory and hold state', function () {
    $this->freezeTime();
    billSummarySeed();
    $runner = billSummaryUser('runner', 'pricing-read-runner@pos.com');
    $cashier = billSummaryUser('kasir', 'pricing-read-cashier@pos.com');
    [$order] = billSummaryOrder($runner);
    tableHoldMenu();
    $heldTable = tableHoldTable();
    $this->actingAs($runner, 'sanctum')->postJson('/api/tables/'.$heldTable->id.'/hold')->assertCreated();
    $tables = [
        'orders' => 'id', 'order_items' => 'id', 'payments' => 'id',
        'ingredients' => 'id', 'cash_transactions' => 'id', 'tables' => 'id',
        'cache' => 'key', 'cache_locks' => 'key',
    ];
    $snapshot = fn (): array => collect($tables)->map(fn (string $key, string $table): string => DB::table($table)->orderBy($key)->get()->toJson())->all();
    $before = $snapshot();
    $queries = [];
    DB::listen(function (QueryExecuted $event) use (&$queries): void {
        $queries[] = $event->sql;
    });

    foreach ([$runner, $cashier] as $user) {
        $this->actingAs($user, 'sanctum')->getJson('/api/orders/'.$order->id)
            ->assertOk()->assertJsonPath('data.bill.total', 4043);
        $this->getJson('/api/orders/'.$order->id)->assertOk();
    }

    expect($snapshot())->toBe($before);
    expect($queries)->not->toBeEmpty();
    foreach ($queries as $query) {
        expect(strtolower(ltrim($query)))->toStartWith('select ');
    }
});
