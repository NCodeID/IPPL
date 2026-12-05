<?php

use App\Models\Category;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Permission;
use App\Models\Product;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

function checkoutOrder(User $creator, string $status = 'served', int $subtotal = 3500, string $type = 'takeaway'): Order
{
    $category = Category::firstOrCreate(['name' => 'Checkout menu'], ['is_active' => true]);
    $product = Product::firstOrCreate(['name' => 'Checkout dish'], ['category_id' => $category->id, 'price' => 999999]);
    $order = Order::create([
        'order_number' => 'CHECKOUT-'.Str::uuid(), 'runner_id' => $creator->id,
        'customer_name' => 'Checkout customer', 'order_type' => $type,
        'table_id' => $type === 'dine_in' ? tableHoldTable()->id : null,
        'status' => $status, 'subtotal' => $subtotal, 'discount' => 0, 'tax' => 0,
    ]);
    $order->items()->create(['product_id' => $product->id, 'quantity' => 1, 'unit_price' => $subtotal]);

    return $order;
}

function checkoutAttempt(Order $order, string $status, string $type = 'qris'): Payment
{
    $method = PaymentMethod::firstOrCreate(['name' => 'Checkout '.$type], ['type' => $type, 'is_active' => true]);

    return Payment::create([
        'order_id' => $order->id, 'payment_method_id' => $method->id,
        'amount' => 3500, 'status' => $status, 'payment_reference' => 'ATTEMPT-'.Str::uuid(),
        'snap_token' => 'never-expose-snap-token',
    ]);
}

test('checkout rejects guests with 401', function () {
    $this->getJson('/api/cashier/checkout')->assertUnauthorized();
});

test('checkout admits active cashier and admin with both permissions', function (string $role) {
    $actor = tableHoldUser($role);

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertOk()
        ->assertJsonPath('view', 'served')->assertJsonPath('pricing', ['currency' => 'IDR', 'kind' => 'preview'])
        ->assertJsonPath('summary.all_unpaid', ['count' => 0, 'preview_total' => 0])
        ->assertJsonPath('summary.served', ['count' => 0, 'preview_total' => 0])
        ->assertJsonPath('summary.ready_to_initiate', ['count' => 0, 'preview_total' => 0])
        ->assertJsonPath('anomalies.completed_without_success_count', 0)
        ->assertJsonPath('meta.per_page', 15)->assertJsonPath('meta.total', 0);
})->with(['kasir', 'admin']);

test('checkout rejects inactive authorized roles with 403', function (string $role) {
    $actor = tableHoldUser($role, false);

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertForbidden();
})->with(['kasir', 'admin']);

test('checkout rejects other roles even with all permissions with 403', function (string $role) {
    $actor = tableHoldUser($role);
    $actor->role->permissions()->sync(Permission::pluck('id'));

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertForbidden();
})->with(['runner', 'akuntan', 'dapur', 'gudang']);

test('checkout requires each permission independently with 403', function (string $role, string $missing) {
    $actor = tableHoldUser($role);
    $actor->role->permissions()->detach(Permission::where('name', $missing)->value('id'));

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertForbidden();
})->with(['kasir', 'admin'])->with(['manage_orders', 'manage_payments']);

test('unpaid views summaries and eligibility count orders rather than attempts', function () {
    $this->freezeTime();
    $actor = tableHoldUser('kasir');
    $pending = checkoutOrder($actor, 'pending', 10);
    $cooking = checkoutOrder($actor, 'cooking');
    $ready = checkoutOrder($actor, 'ready', 160000);
    $served = checkoutOrder($actor);
    foreach (['failed', 'failed', 'expired', 'expired'] as $status) {
        checkoutAttempt($served, $status);
    }
    $unresolved = checkoutOrder($actor, subtotal: 10);
    checkoutAttempt($unresolved, 'pending');
    $paid = checkoutOrder($actor);
    checkoutAttempt($paid, 'failed');
    checkoutAttempt($paid, 'success');
    checkoutAttempt($paid, 'pending');
    checkoutOrder($actor, 'cancelled');
    checkoutOrder($actor, 'completed');
    $completedPaid = checkoutOrder($actor, 'completed');
    checkoutAttempt($completedPaid, 'success');

    $all = $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout?view=all_unpaid&per_page=100')
        ->assertOk()->assertJsonPath('summary', [
            'all_unpaid' => ['count' => 5, 'preview_total' => 192910],
            'served' => ['count' => 2, 'preview_total' => 4055],
            'ready_to_initiate' => ['count' => 1, 'preview_total' => 4043],
        ])->assertJsonPath('anomalies.completed_without_success_count', 1)->assertJsonPath('meta.total', 5);

    expect(array_column($all->json('data'), 'id'))->toBe([$unresolved->id, $served->id, $ready->id, $cooking->id, $pending->id]);
    expect(array_column($all->json('data'), 'can_initiate_payment'))->toBe([false, true, false, false, false]);
    expect(array_column($all->json('data'), 'payment_in_progress'))->toBe([true, false, false, false, false]);
    $servedPage = $this->getJson('/api/cashier/checkout?view=served&per_page=1&page=2')
        ->assertOk()->assertJsonPath('meta.total', 2)->assertJsonPath('data.0.id', $served->id);
    expect($servedPage->json('summary'))->toBe($all->json('summary'));
    expect($servedPage->json('anomalies'))->toBe($all->json('anomalies'));
});

test('pending attempts of either method block future initiation without becoming paid', function (string $method) {
    $actor = tableHoldUser('kasir');
    $order = checkoutOrder($actor);
    checkoutAttempt($order, 'pending', $method);

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertOk()
        ->assertJsonPath('data.0.payment_in_progress', true)->assertJsonPath('data.0.can_initiate_payment', false)
        ->assertJsonPath('summary.served.count', 1)->assertJsonPath('summary.ready_to_initiate.count', 0);
})->with(['cash', 'qris']);

test('checkout previews match existing detail using historical lines rather than provisional fields', function (int $subtotal, int $service, int $tax, int $due, string $type) {
    $actor = tableHoldUser('kasir');
    $order = checkoutOrder($actor, subtotal: $subtotal, type: $type);
    $order->update(['subtotal' => 1, 'service_charge' => 123, 'tax' => 777]);
    checkoutAttempt($order, 'failed');

    $response = $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertOk()
        ->assertJsonPath('pricing.kind', 'preview')->assertJsonPath('data.0.order_type', $type)
        ->assertJsonPath('data.0.customer_name', 'Checkout customer')->assertJsonPath('data.0.status', 'served')
        ->assertJsonPath('data.0.bill_preview.subtotal', $subtotal)->assertJsonPath('data.0.bill_preview.service_charge', $service)
        ->assertJsonPath('data.0.bill_preview.tax', $tax)->assertJsonPath('data.0.bill_preview.total', $due)
        ->assertJsonPath('summary.all_unpaid.preview_total', $due)->assertJsonPath('data.0.can_initiate_payment', true)
        ->assertDontSee('never-expose-snap-token');
    $detail = $this->getJson('/api/orders/'.$order->id)->assertOk();

    expect($response->json('data.0.bill_preview'))->toBe($detail->json('data.bill'));
    expect($response->json('data.0.table'))->toBe($order->table === null ? null : ['id' => $order->table->id, 'number' => $order->table->number]);
    $this->assertDatabaseHas('orders', ['id' => $order->id, 'subtotal' => 1, 'service_charge' => 123, 'tax' => 777, 'total' => 901]);
})->with([[5, 0, 1, 6], [10, 1, 1, 12], [3500, 175, 368, 4043], [160000, 8000, 16800, 184800]])->with(['dine_in', 'takeaway']);

test('checkout pagination breaks timestamp ties by id and retains validated view parameters', function () {
    $this->freezeTime();
    $actor = tableHoldUser('kasir');
    $ids = [];
    for ($i = 0; $i < 5; $i++) {
        $ids[] = checkoutOrder($actor)->id;
    }
    $observed = [];

    for ($page = 1; $page <= 3; $page++) {
        $response = $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout?view=served&per_page=2&page='.$page)
            ->assertOk()->assertJsonPath('meta.current_page', $page)->assertJsonPath('meta.total', 5)
            ->assertJsonPath('summary.served', ['count' => 5, 'preview_total' => 20215]);
        $observed = array_merge($observed, array_column($response->json('data'), 'id'));
        parse_str(parse_url($response->json('links.first'), PHP_URL_QUERY), $query);
        expect($query)->toMatchArray(['view' => 'served', 'per_page' => '2', 'page' => '1']);
    }

    expect($observed)->toBe(array_reverse($ids));
    $this->getJson('/api/cashier/checkout?page=9&per_page=100')->assertOk()->assertJsonPath('data', [])->assertJsonPath('meta.total', 5);
});

test('sharing the preview projection preserves legacy detail discount behavior', function (int $discount, int $due) {
    $actor = tableHoldUser('kasir');
    $order = checkoutOrder($actor);
    $order->update(['subtotal' => max(3500, $discount), 'discount' => $discount]);

    $detail = $this->actingAs($actor, 'sanctum')->getJson('/api/orders/'.$order->id)->assertOk()
        ->assertJsonPath('data.bill.service_charge', 175)->assertJsonPath('data.bill.tax', 368)
        ->assertJsonPath('data.bill.total', $due);
    $checkout = $this->getJson('/api/cashier/checkout')->assertOk()->assertJsonPath('summary.served.preview_total', $due);

    expect($checkout->json('data.0.bill_preview'))->toBe($detail->json('data.bill'));
})->with([[500, 3543], [5000, 543]]);

test('checkout rejects invalid filters and pagination with 422', function (array $query, string $field) {
    $actor = tableHoldUser('kasir');

    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout?'.http_build_query($query))
        ->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    [['view' => 'ready'], 'view'], [['view' => ['served']], 'view'],
    [['page' => 0], 'page'], [['page' => '1.5'], 'page'], [['page' => [1]], 'page'],
    [['per_page' => 0], 'per_page'], [['per_page' => 101], 'per_page'], [['per_page' => [1]], 'per_page'],
]);

test('checkout polling performs only reads and preserves business rows and a live hold', function () {
    $this->freezeTime();
    $actor = tableHoldUser('kasir');
    $order = checkoutOrder($actor);
    checkoutAttempt($order, 'pending');
    tableHoldMenu();
    $table = tableHoldTable();
    $token = $this->actingAs($actor, 'sanctum')->postJson('/api/tables/'.$table->id.'/hold')->assertCreated()->json('data.hold_token');
    $tables = ['orders' => 'id', 'order_items' => 'id', 'payments' => 'id', 'ingredients' => 'id', 'cash_transactions' => 'id', 'tables' => 'id', 'cache' => 'key', 'cache_locks' => 'key'];
    $snapshot = fn (): array => collect($tables)->map(fn (string $key, string $table): string => DB::table($table)->orderBy($key)->get()->toJson())->all();
    $before = $snapshot();
    $queries = [];
    DB::listen(function (QueryExecuted $event) use (&$queries): void {
        $queries[] = $event->sql;
    });

    foreach (['served', 'all_unpaid'] as $view) {
        $this->getJson('/api/cashier/checkout?view='.$view)->assertOk()->assertDontSee($token)->assertDontSee('never-expose-snap-token');
    }

    expect($snapshot())->toBe($before);
    foreach ($queries as $query) {
        expect(strtolower(ltrim($query)))->toStartWith('select ');
    }
});

test('checkout query count does not grow with order or payment attempt count', function () {
    $actor = tableHoldUser('kasir')->load('role');
    checkoutOrder($actor);
    $queries = [];
    DB::listen(function (QueryExecuted $event) use (&$queries): void {
        $queries[] = $event->sql;
    });
    $this->actingAs($actor, 'sanctum')->getJson('/api/cashier/checkout')->assertOk();
    $initialCount = count($queries);
    for ($i = 0; $i < 9; $i++) {
        $order = checkoutOrder($actor);
        checkoutAttempt($order, 'failed');
        checkoutAttempt($order, 'expired');
    }
    $queries = [];

    $this->getJson('/api/cashier/checkout')->assertOk()->assertJsonPath('meta.total', 10);

    expect(count($queries))->toBe($initialCount);
});
