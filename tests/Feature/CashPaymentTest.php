<?php

use App\Models\CashCategory;
use App\Models\CashTransaction;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Permission;
use App\Models\Product;
use Illuminate\Database\Connection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require_once dirname(__DIR__).'/CashPaymentFixtures.php';

uses(RefreshDatabase::class);

test('cash payments reject guests with 401', function () {
    $order = cashPaymentOrder(cashPaymentUser());

    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertUnauthorized();
});

test('cash payments reject inactive authorized roles with 403', function (string $role) {
    $actor = cashPaymentUser($role, false);
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertForbidden();
})->with(['kasir', 'admin']);

test('cash payments reject other roles even with all permissions with 403', function (string $role) {
    $actor = cashPaymentUser($role);
    $actor->role->permissions()->sync(Permission::pluck('id'));
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertForbidden();
})->with(['runner', 'akuntan', 'dapur', 'gudang']);

test('cash payments require both permissions independently with 403', function (string $role, string $missing) {
    $actor = cashPaymentUser($role);
    $actor->role->permissions()->detach(Permission::where('name', $missing)->value('id'));
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertForbidden();
})->with(['kasir', 'admin'])->with(['manage_orders', 'manage_payments']);

test('authorized actors atomically freeze settle and post gross cash for either order type', function (string $role, string $type, int $tender) {
    $this->freezeTime();
    $actor = cashPaymentUser($role);
    $creator = cashPaymentUser('runner');
    $order = cashPaymentOrder($creator, attributes: ['order_type' => $type]);
    tableHoldMenu();
    $items = DB::table('order_items')->get()->toJson();
    $stock = DB::table('ingredients')->get()->toJson();

    $response = $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => $tender])
        ->assertCreated()->assertJsonPath('data.payment.status', 'success')->assertJsonPath('data.payment.method', 'cash')
        ->assertJsonPath('data.payment.amount', 184800)->assertJsonPath('data.payment.tendered_amount', $tender)
        ->assertJsonPath('data.payment.change_amount', $tender - 184800)->assertJsonPath('data.order.status', 'completed');

    $payment = Payment::sole();
    $ledger = CashTransaction::sole();
    $this->assertDatabaseHas('orders', ['id' => $order->id, 'subtotal' => 160000, 'discount' => 0, 'service_charge' => 8000, 'tax' => 16800, 'total' => 184800, 'status' => 'completed']);
    expect($payment->cashier_id)->toBe($actor->id);
    expect($ledger->amount)->toBe(184800);
    expect($ledger->payment_id)->toBe($payment->id);
    expect($ledger->fee_payment_id)->toBeNull();
    expect($ledger->recorded_by)->toBe($actor->id);
    expect($ledger->cashCategory->name)->toBe('Penjualan');
    expect($ledger->cashCategory->type)->toBe('in');
    expect($response->json('data.payment.reference'))->toBe($payment->payment_reference);
    expect($response->json('data.order.completed_at'))->toBe($order->fresh()->completed_at->toISOString());
    expect($order->fresh()->completed_at->equalTo($payment->paid_at))->toBeTrue();
    expect(DB::table('order_items')->get()->toJson())->toBe($items);
    expect(DB::table('ingredients')->get()->toJson())->toBe($stock);
    if ($type === 'dine_in') {
        $this->getJson('/api/tables/'.$order->table_id)->assertOk()->assertJsonPath('status', 'available');
    }
})->with(['kasir', 'admin'])->with(['dine_in', 'takeaway'])->with([184800, 200000]);

test('cash settlement uses integer half up historical item amounts', function (int $subtotal, int $service, int $tax, int $due) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, $subtotal);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => $due])
        ->assertCreated()->assertJsonPath('data.payment.amount', $due)->assertJsonPath('data.payment.change_amount', 0);

    $this->assertDatabaseHas('orders', ['id' => $order->id, 'service_charge' => $service, 'tax' => $tax, 'total' => $due]);
    expect(Payment::sole()->amount)->toBe($due);
    expect(CashTransaction::sole()->amount)->toBe($due);
})->with([[0, 0, 0, 0], [5, 0, 1, 6], [10, 1, 1, 12], [14, 1, 2, 17], [3500, 175, 368, 4043], [160000, 8000, 16800, 184800]]);

test('cash cannot initiate from another order status with 409', function (string $status) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['status' => $status]);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['pending', 'cooking', 'ready', 'cancelled', 'completed']);

test('cash payment returns 404 for an unknown order', function () {
    $this->actingAs(cashPaymentUser(), 'sanctum')->postJson('/api/orders/999999/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertNotFound();
});

test('cash rejects invalid tender inputs without freezing or posting with 422', function (mixed $tender) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => $tender])
        ->assertUnprocessable()->assertJsonValidationErrors('tendered_amount');

    expect($order->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with([null, -1, 1.5, 1.0e20, '18446744073709551615', '200000', '2e5', true, [[200000]], 184799]);

test('cash rejects unsupported methods with 422', function (string $method) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => $method, 'tendered_amount' => 200000])
        ->assertUnprocessable()->assertJsonValidationErrors('method');
})->with(['qris', 'card', 'transfer', 'CASH']);

test('cash rejects forged or unexpected fields with 422', function (string $field) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000, $field => 1])
        ->assertUnprocessable()->assertJsonValidationErrors($field);

    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['amount', 'subtotal', 'discount', 'service_charge', 'tax', 'status', 'paid_at', 'payment_reference', 'cashier_id', 'change_amount', 'order_id', 'payment_method_id', 'completed_at', 'snap_token', 'unexpected']);

test('cash rejects legacy discounts without silently zeroing them with 409', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['discount' => 100]);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    expect($order->fresh()->getAttributes())->toBe($before);
});

test('cash rejects pending and unproven legacy attempt histories without erasing them', function (string $history) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['service_charge' => 8000, 'tax' => 16000]);
    $statuses = str_starts_with($history, 'pending') ? ['pending'] : ['failed', 'expired', 'failed'];
    $method = $history === 'pending qris'
        ? PaymentMethod::create(['name' => 'QRIS legacy', 'type' => 'qris', 'is_active' => true])
        : PaymentMethod::sole();
    foreach ($statuses as $status) {
        Payment::create(['order_id' => $order->id, 'payment_method_id' => $method->id, 'amount' => 184000, 'status' => $status, 'payment_reference' => 'LEGACY-'.Str::uuid()]);
    }
    $before = DB::table('payments')->get()->toJson();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    expect(DB::table('payments')->get()->toJson())->toBe($before);
    $this->assertDatabaseCount('cash_transactions', 0);
    expect($order->fresh()->status)->toBe('served');
})->with(['pending qris', 'pending cash', 'failed expired']);

test('equivalent cash replay returns the original facts without any financial write', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $request = ['method' => 'cash', 'tendered_amount' => 200000];
    $first = $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', $request)->assertCreated();
    $before = [DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson(), $order->fresh()->getAttributes()];
    PaymentMethod::sole()->update(['is_active' => false]);
    CashCategory::sole()->update(['is_active' => false]);
    Product::where('name', 'Cash dish')->update(['price' => 700000]);

    $this->postJson('/api/orders/'.$order->id.'/payments', $request)->assertOk()->assertExactJson($first->json());

    expect([DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson(), $order->fresh()->getAttributes()])->toBe($before);
});

test('actor or tender mismatched replays conflict without another success', function (bool $otherActor) {
    $actor = cashPaymentUser();
    $other = cashPaymentUser('admin');
    $order = cashPaymentOrder($actor);
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();

    $this->actingAs($otherActor ? $other : $actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => $otherActor ? 200000 : 210000])->assertConflict();

    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 1);
})->with([true, false]);

test('an accepted payment with missing gross ledger cannot be replayed or repaired', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();
    CashTransaction::query()->delete();

    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('cash ledger SQL failure rolls back the payment freeze and completion', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $before = $order->fresh()->getAttributes();
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection): void {
        if (str_starts_with(strtolower($sql), 'insert into `cash_transactions`')) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Injected ledger failure'");
        }
    });

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertServerError();

    expect($order->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('completion removes active financial and monitor entries but preserves another live table hold', function () {
    $actor = cashPaymentUser();
    $runner = cashPaymentUser('runner');
    $table = tableHoldTable();
    $token = $this->actingAs($runner, 'sanctum')->postJson('/api/tables/'.$table->id.'/hold')->assertCreated()->json('data.hold_token');
    $order = cashPaymentOrder($runner, attributes: ['order_type' => 'dine_in', 'table_id' => $table->id]);
    $cache = DB::table('cache')->get()->toJson();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();
    $this->getJson('/api/orders/monitor')->assertOk()->assertJsonPath('counts.total', 0);
    $this->getJson('/api/cashier/checkout')->assertOk()->assertJsonPath('summary.all_unpaid.count', 0);
    $this->getJson('/api/tables/'.$table->id)->assertOk()->assertJsonPath('status', 'occupied');

    expect(DB::table('cache')->get()->toJson())->toBe($cache);
    expect($token)->not->toBeEmpty();
});

test('cash cannot silently repair missing inactive or misclassified setup', function (string $broken) {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    match ($broken) {
        'missing method' => PaymentMethod::query()->delete(),
        'inactive method' => PaymentMethod::query()->update(['is_active' => false]),
        'missing category' => CashCategory::query()->delete(),
        'inactive category' => CashCategory::query()->update(['is_active' => false]),
        'wrong category type' => CashCategory::query()->update(['type' => 'out']),
    };
    $before = $order->fresh()->getAttributes();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    expect($order->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['missing method', 'inactive method', 'missing category', 'inactive category', 'wrong category type']);

test('cash rejects empty input with 422 and cannot overflow server fee arithmetic', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, PHP_INT_MAX - 100);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', [])
        ->assertUnprocessable()->assertJsonValidationErrors(['method', 'tendered_amount']);
    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => PHP_INT_MAX])->assertUnprocessable();

    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('another active order still occupies a table after one cash completion', function () {
    $actor = cashPaymentUser();
    $table = tableHoldTable();
    $order = cashPaymentOrder($actor, attributes: ['order_type' => 'dine_in', 'table_id' => $table->id]);
    $other = cashPaymentOrder($actor, attributes: ['order_type' => 'dine_in', 'table_id' => $table->id, 'status' => 'ready']);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();
    $this->getJson('/api/tables/'.$table->id)->assertOk()->assertJsonPath('status', 'processing')->assertJsonPath('active_orders_count', 1);

    expect($other->fresh()->status)->toBe('ready');
});

test('an unrelated legacy accepted payment cannot authorize a new cash settlement', function () {
    $this->freezeTime();
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['service_charge' => 8000, 'tax' => 16000, 'status' => 'completed', 'completed_at' => now()]);
    $method = PaymentMethod::create(['name' => 'QRIS legacy', 'type' => 'qris', 'is_active' => true]);
    $payment = Payment::create([
        'order_id' => $order->id, 'payment_method_id' => $method->id, 'cashier_id' => $actor->id,
        'amount' => 184000, 'tendered_amount' => 200000, 'change_amount' => 16000,
        'status' => 'success', 'paid_at' => now(), 'payment_reference' => 'LEGACY-SUCCESS',
    ]);
    CashTransaction::create(['cash_category_id' => CashCategory::sole()->id, 'payment_id' => $payment->id, 'recorded_by' => $actor->id, 'amount' => 184000, 'transacted_at' => now()]);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 1);
    expect($payment->fresh()->status)->toBe('success');
});

test('cash settlement preserves unrelated stored order attributes without triggering normalization', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    DB::table('orders')->where('id', $order->id)->update(['customer_name' => '  Legacy customer  ', 'note' => '  Keep note  ']);
    $before = $order->fresh()->getRawOriginal();
    foreach (['subtotal', 'discount', 'service_charge', 'tax', 'total', 'status', 'completed_at', 'updated_at'] as $field) {
        unset($before[$field]);
    }

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();

    expect(array_intersect_key($order->fresh()->getRawOriginal(), $before))->toBe($before);
});

test('cash rejects a changed table association instead of using the bound order snapshot', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor, attributes: ['order_type' => 'dine_in']);
    $otherTable = tableHoldTable(2);
    $changed = false;
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection) use ($order, $otherTable, &$changed): void {
        if (! $changed && str_contains($sql, 'from `tables`') && str_contains($sql, 'for update')) {
            $changed = true;
            $connection->table('orders')->where('id', $order->id)->update(['table_id' => $otherTable->id]);
        }
    });

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    expect($changed)->toBeTrue();
    expect($order->fresh()->table_id)->toBe($order->table_id);
    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('a malformed order identifier cannot settle a numerically matching order', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'not-an-order/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertNotFound();

    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('an unsigned legacy tender beyond PHP range cannot masquerade as an equivalent replay', function () {
    $actor = cashPaymentUser();
    $order = cashPaymentOrder($actor);
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();
    DB::table('payments')->update(['tendered_amount' => '18446744073709551615', 'change_amount' => PHP_INT_MAX - 184000]);

    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => PHP_INT_MAX])->assertConflict();

    expect((string) DB::table('payments')->value('tendered_amount'))->toBe('18446744073709551615');
    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 1);
});
