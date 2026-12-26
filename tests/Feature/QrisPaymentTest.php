<?php

use App\Models\CashCategory;
use App\Models\CashTransaction;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Permission;
use App\Models\Product;
use Illuminate\Database\Connection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

require_once dirname(__DIR__).'/QrisPaymentFixtures.php';

uses(RefreshDatabase::class);

test('qris freezes historical pricing and dispatches only one Sandbox QRIS intent', function (string $type, int $subtotal, int $due) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor, $subtotal, ['order_type' => $type]);
    qrisTokenFake();
    $first = $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])
        ->assertCreated()->assertJsonPath('data.payment.status', 'pending')->assertJsonPath('data.payment.amount', $due)
        ->assertJsonPath('data.quote.kind', 'frozen')->assertJsonPath('data.fee.status', 'UNKNOWN')->assertJsonPath('data.fee.amount', null);

    $payment = Payment::sole();
    expect($payment->payment_reference)->toMatch('/\AQSB1-[A-Za-z0-9_-]{22}-[A-Za-z0-9_-]{22}\z/')->toHaveLength(50);
    expect($order->fresh()->total)->toBe($due);
    expect($order->fresh()->status)->toBe('served');
    expect($payment->snap_token)->toBe('test-token');
    Http::assertSent(fn ($request) => $request->url() === 'https://app.sandbox.midtrans.com/snap/v1/transactions'
        && $request->method() === 'POST' && $request['transaction_details']['order_id'] === $payment->payment_reference
        && $request['transaction_details']['gross_amount'] === $due && $request['enabled_payments'] === ['other_qris']
        && $request['customer_imposed_payment_fee']['enable'] === false
        && $request->hasHeader('Authorization', 'Basic '.base64_encode('SB-Mid-server-test-only:')));
    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertOk()->assertExactJson($first->json());
    Http::assertSentCount(1);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['dine_in', 'takeaway'])->with([[160000, 184800], [3500, 4043], [14, 17], [10, 12], [5, 6]]);

test('missing or unsafe QRIS configuration cannot freeze an order', function (string $key, mixed $value) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    config([$key => $value]);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServiceUnavailable();

    expect($order->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    Http::assertNothingSent();
})->with([['services.midtrans.server_key', null], ['services.midtrans.server_key', 'Mid-server-production'], ['services.midtrans.merchant_id', ''], ['services.midtrans.merchant_id', 'BAD MERCHANT'], ['services.midtrans.payment_method_id', null], ['app.key', 'base64:invalid'], ['app.key', 'short']]);

test('unavailable or ambiguous Snap creation leaves one pending intent and retries only with the same reference', function (string $failure) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $fake = match ($failure) {
        'timeout' => Http::failedConnection(), 'server' => Http::response([], 503),
        'duplicate' => Http::response(['error_messages' => ['order_id taken']], 406),
        'redirect' => Http::response(['token' => 'secret-token', 'redirect_url' => 'https://evil.example/pay'], 201),
    };
    Http::fake(['https://app.sandbox.midtrans.com/snap/v1/transactions' => $fake]);

    $response = $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris']);
    expect($response->status())->toBeIn([202, 503]);
    // DPPL 5.4.5: selama belum punya snap_token, permintaan Snap dikirim lagi untuk payment yang sama.
    $retry = $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])
        ->assertStatus(in_array($failure, ['timeout', 'server'], true) ? 503 : 202);
    // SKPL UC-27: bila Midtrans tidak bisa dihubungi, kasir harus mendapat pesan gagal.
    if ($failure === 'timeout') {
        $retry->assertJsonPath('message', 'Midtrans tidak dapat dihubungi. Periksa koneksi internet, lalu buat kode QRIS lagi.');
        expect($order->fresh()->status)->toBe(Order::STATUS_SERVED);
    }
    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();
    expect(Payment::sole()->status)->toBe('pending');
    expect(Payment::sole()->snap_token)->toBeNull();
    expectSameSnapDispatch(2, Payment::sole());
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['timeout', 'server', 'duplicate', 'redirect']);

test('verified QRIS success and duplicate callbacks post gross and complete only once', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk()->assertJsonPath('data.payment.status', 'success');
    $before = [DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()];
    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment, ['transaction_status' => 'pending']))->assertOk();

    expect([DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()])->toBe($before);
    expect($payment->fresh()->status)->toBe('success');
    expect($payment->order->fresh()->status)->toBe('completed');
    expect(CashTransaction::sole()->payment_id)->toBe($payment->id);
    expect(CashTransaction::sole()->amount)->toBe(184800);
    expect(CashTransaction::sole()->fee_payment_id)->toBeNull();
});

test('valid signature does not authorize mismatched provider facts', function (array $change) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment, $change))]);

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertConflict();

    expect($payment->fresh()->status)->toBe('pending');
    $this->assertDatabaseCount('cash_transactions', 0);
})->with([[['order_id' => 'wrong']], [['gross_amount' => '184801.00']], [['gross_amount' => '184800.01']], [['gross_amount' => 184800]], [['currency' => 'USD']], [['payment_type' => 'gopay']], [['payment_type' => 'shopeepay']], [['merchant_id' => 'OTHER']], [['fraud_status' => 'challenge']], [['status_code' => '201']]]);

test('invalid notification signature or raw fields cannot reach provider', function (array $change, int $status) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);

    $this->postJson('/api/payments/midtrans/notifications', array_replace(qrisNotification($payment), $change))->assertStatus($status);

    Http::assertSentCount(1);
    expect($payment->fresh()->status)->toBe('pending');
})->with([[['signature_key' => str_repeat('0', 128)], 403], [['status_code' => 200], 400], [['gross_amount' => null], 400]]);

test('local payment GET is read only token free and scoped while reconciliation handles Snap 404', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    $path = '/api/orders/'.$payment->order_id.'/payments/'.$payment->id;
    $before = [DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cache')->get()->toJson()];

    $this->getJson($path)->assertOk()->assertJsonMissingPath('data.checkout')->assertJsonPath('data.fee.amount', null);
    expect([DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cache')->get()->toJson()])->toBe($before);
    Http::assertSentCount(1);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(['status_code' => '404'], 404)]);
    $this->postJson($path.'/reconcile')->assertStatus(202);
    expect($payment->fresh()->status)->toBe('pending');
    $this->getJson('/api/orders/'.cashPaymentOrder($actor)->id.'/payments/'.$payment->id)->assertNotFound();
});

test('private QRIS routes enforce role active status and both separate permissions', function (string $role, ?string $missing, bool $active) {
    $creator = qrisPaymentUser();
    $payment = qrisInitiate($this, $creator);
    $actor = qrisPaymentUser($role, $active);
    if ($missing !== null) {
        $actor->role->permissions()->detach(Permission::where('name', $missing)->value('id'));
    }
    $path = '/api/orders/'.$payment->order_id.'/payments/'.$payment->id;

    $this->actingAs($actor, 'sanctum')->getJson($path)->assertForbidden();
    $this->postJson($path.'/reconcile')->assertForbidden();
    $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'qris'])->assertForbidden();
})->with([['runner', null, true], ['akuntan', null, true], ['dapur', null, true], ['gudang', null, true], ['kasir', null, false], ['admin', null, false], ['kasir', 'manage_orders', true], ['kasir', 'manage_payments', true], ['admin', 'manage_orders', true], ['admin', 'manage_payments', true]]);

test('ledger SQL failure rolls back QRIS finalization and keeps frozen pending intent', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    $before = [DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson()];
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection): void {
        if (str_starts_with(strtolower($sql), 'insert into `cash_transactions`')) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Injected QRIS ledger failure'");
        }
    });

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertStatus(503);

    expect([DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson()])->toBe($before);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('qris rejects forged request keys statuses and invalid mapped methods before writes', function (array $change, ?string $status) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor, attributes: $status === null ? [] : ['status' => $status]);
    $before = $order->fresh()->getAttributes();

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', array_replace(['method' => 'qris'], $change))
        ->assertStatus($status === null ? 422 : 409);

    expect($order->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    Http::assertNothingSent();
})->with([[['amount' => 1], null], [['tendered_amount' => 200000], null], [['discount' => 10], null], [['snap_token' => 'forged'], null], [[], 'pending'], [[], 'cooking'], [[], 'ready'], [[], 'completed'], [[], 'cancelled']]);

test('qris rejects inactive missing or non QRIS mapped record without freezing', function (string $broken) {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $method = PaymentMethod::find(config('services.midtrans.payment_method_id'));
    match ($broken) {
        'missing' => $method->delete(),
        'inactive' => $method->update(['is_active' => false]),
        'cash' => $method->update(['type' => 'cash']),
    };

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServiceUnavailable();

    $this->assertDatabaseCount('payments', 0);
    expect($order->fresh()->service_charge)->toBe(0);
    Http::assertNothingSent();
})->with(['missing', 'inactive', 'cash']);

test('qris signed quote rejects tampering key merchant and legacy reference mismatches before provider calls', function (string $tamper) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    match ($tamper) {
        'quote' => DB::table('orders')->where('id', $payment->order_id)->update(['tax' => 16001]),
        'amount' => DB::table('payments')->where('id', $payment->id)->update(['amount' => 184001]),
        'method' => DB::table('payments')->where('id', $payment->id)->update(['payment_method_id' => PaymentMethod::where('type', 'cash')->value('id')]),
        'reference' => DB::table('payments')->where('id', $payment->id)->update(['payment_reference' => 'QSB1-'.str_repeat('a', 22).'-'.str_repeat('b', 22)]),
        'legacy' => DB::table('payments')->where('id', $payment->id)->update(['payment_reference' => 'LEGACY-QRIS']),
        'key' => config(['app.key' => 'base64:'.base64_encode(str_repeat('k', 32))]),
        'merchant' => config(['services.midtrans.merchant_id' => 'OTHER']),
    };
    $path = '/api/orders/'.$payment->order_id.'/payments';

    $this->postJson($path, ['method' => 'qris'])->assertConflict();
    $this->postJson($path.'/'.$payment->id.'/reconcile')->assertConflict();
    $this->getJson($path.'/'.$payment->id)->assertConflict();

    Http::assertSentCount(1);
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['quote', 'amount', 'method', 'reference', 'legacy', 'key', 'merchant']);

test('other cashiers can read reconcile but never take over a pending token', function () {
    $creator = qrisPaymentUser();
    $payment = qrisInitiate($this, $creator);
    $other = qrisPaymentUser();
    $path = '/api/orders/'.$payment->order_id.'/payments';

    $this->actingAs($other, 'sanctum')->postJson($path, ['method' => 'qris'])->assertConflict();
    $this->getJson($path.'/'.$payment->id)->assertOk()->assertJsonMissingPath('data.checkout');
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);
    $this->postJson($path.'/'.$payment->id.'/reconcile')->assertOk()->assertJsonPath('data.payment.status', 'success');

    expect($payment->fresh()->cashier_id)->toBe($creator->id);
    expect(CashTransaction::sole()->recorded_by)->toBe($creator->id);
    $this->postJson($path, ['method' => 'qris'])->assertConflict();
    $this->actingAs($creator, 'sanctum')->postJson($path, ['method' => 'qris'])->assertOk()->assertJsonMissingPath('data.checkout');
});

test('ambiguous or unsupported provider subattempt states never free the cash guard', function (string $state) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment, ['transaction_status' => $state]))]);

    $response = $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile');
    expect($response->status())->toBeIn([200, 202]);
    $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();

    expect($payment->fresh()->status)->toBe('pending');
    expect($payment->order->status)->toBe('served');
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['pending', 'deny', 'cancel', 'failure', 'capture', 'authorize', 'refund', 'chargeback', 'partial_refund', 'unexpected']);

test('verified expire closes that session and a new controlled QRIS attempt reuses the original quote', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment, ['transaction_status' => 'expire']))]);
    $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile')->assertOk()->assertJsonPath('data.payment.status', 'expired');
    Product::query()->update(['price' => 888888]);
    DB::table('order_items')->where('order_id', $payment->order_id)->update(['unit_price' => 999999]);
    qrisTokenFake();

    $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'qris'])->assertCreated()->assertJsonPath('data.payment.amount', 184800);

    expect(Payment::count())->toBe(2);
    expect($payment->fresh()->status)->toBe('expired');
    expect(Payment::latest('id')->first()->payment_reference)->not->toBe($payment->payment_reference);
    expect($payment->order->fresh()->total)->toBe(184800);
    $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertConflict();
});

test('callback may win during token HTTP call without token persistence rewriting accepted payment', function () {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $level = DB::transactionLevel();
    Http::fake([
        'https://app.sandbox.midtrans.com/snap/v1/transactions' => function ($request, $options) use ($level) {
            expect(DB::transactionLevel())->toBe($level);
            expect($options['verify'])->toBeTrue();
            expect($options['allow_redirects'])->toBeFalse();
            expect($options['connect_timeout'])->toBe(3);
            expect($options['timeout'])->toBe(10);
            $payment = Payment::sole();
            $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();

            return Http::response(['token' => 'late-token', 'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v2/vtweb/late-token'], 201);
        },
        'https://api.sandbox.midtrans.com/v2/*/status' => fn () => Http::response(qrisProviderStatus(Payment::sole())),
    ]);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertOk()->assertJsonPath('data.payment.status', 'success')->assertJsonMissingPath('data.checkout');

    expect(Payment::sole()->snap_token)->toBeNull();
    expect(CashTransaction::count())->toBe(1);
});

test('qris guest numeric and order payment scoping boundaries reject before HTTP', function () {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $path = '/api/orders/'.$order->id.'/payments';
    $this->postJson($path, ['method' => 'qris'])->assertUnauthorized();
    $this->getJson($path.'/999')->assertUnauthorized();
    $this->postJson($path.'/999/reconcile')->assertUnauthorized();
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'suffix/payments', ['method' => 'qris'])->assertNotFound();
    $this->getJson($path.'/1suffix')->assertNotFound();
    $this->postJson($path.'/1suffix/reconcile')->assertNotFound();
    Http::assertNothingSent();
});

test('cashier QRIS settlement preserves items stock and live holds while completed leaves checkout', function () {
    $actor = qrisPaymentUser();
    $runner = cashPaymentUser('runner');
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum')->postJson('/api/tables/'.$table->id.'/hold')->assertCreated();
    $order = cashPaymentOrder($runner, attributes: ['order_type' => 'dine_in', 'table_id' => $table->id]);
    tableHoldMenu();
    $snapshot = fn (): array => array_map(fn (string $table): string => DB::table($table)->get()->toJson(), ['order_items', 'ingredients', 'cache', 'tables']);
    $before = $snapshot();
    $payment = qrisInitiate($this, $actor, $order);
    PaymentMethod::where('id', $payment->payment_method_id)->update(['is_active' => false]);
    CashCategory::where('name', 'Penjualan')->update(['is_active' => false]);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();
    expect($snapshot())->toBe($before);
    $this->getJson('/api/cashier/checkout')->assertOk()->assertJsonPath('summary.all_unpaid.count', 0);
    $this->actingAs(cashPaymentUser('kasir'), 'sanctum')->getJson('/api/orders/monitor')->assertOk()->assertJsonPath('counts.total', 0);
    $this->getJson('/api/tables/'.$table->id)->assertOk()->assertJsonPath('status', 'occupied');
    expect(CashTransaction::sole()->cashCategory->type)->toBe('in');
});

test('all quote components and order identity remain authenticated even when totals match', function (string $change) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    if ($change === 'order') {
        $other = cashPaymentOrder($actor, attributes: ['service_charge' => 8000, 'tax' => 16800]);
        DB::table('payments')->where('id', $payment->id)->update(['order_id' => $other->id]);
        $orderId = $other->id;
    } else {
        DB::table('orders')->where('id', $payment->order_id)->update($change === 'subtotal'
            ? ['subtotal' => 160001, 'tax' => 16799] : ['service_charge' => 8001, 'tax' => 16799]);
        $orderId = $payment->order_id;
    }

    $this->postJson('/api/orders/'.$orderId.'/payments', ['method' => 'qris'])->assertConflict();

    Http::assertSentCount(1);
})->with(['subtotal', 'service', 'order']);

test('raw supported app keys work but missing discounts zero and unsafe amounts do not invent QRIS pricing', function () {
    $actor = qrisPaymentUser();
    config(['app.key' => str_repeat('q', 32)]);
    $payment = qrisInitiate($this, $actor);
    $this->getJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id)->assertOk();
    $discount = cashPaymentOrder($actor, attributes: ['discount' => 100]);
    $this->postJson('/api/orders/'.$discount->id.'/payments', ['method' => 'qris'])->assertConflict();
    foreach ([0, PHP_INT_MAX - 100] as $amount) {
        $order = cashPaymentOrder($actor, $amount);
        $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertUnprocessable();
    }
    expect(Payment::count())->toBe(1);
    Http::assertSentCount(1);
});

test('provider unavailable malformed or incomplete verification cannot mutate a pending intent', function (string $failure) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    $fake = match ($failure) {
        'timeout' => Http::failedConnection(),
        'server' => Http::response([], 500),
        'malformed' => Http::response('not-json', 200, ['Content-Type' => 'application/json']),
        'incomplete' => Http::response(['transaction_status' => 'settlement']),
    };
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => $fake]);

    $response = $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile');
    expect($response->status())->toBe($failure === 'incomplete' ? 409 : 503);
    expect($payment->fresh()->status)->toBe('pending');
    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['timeout', 'server', 'malformed', 'incomplete']);

test('notification Status 404 requests provider retry while private reconciliation returns unresolved', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(['status_code' => '404'])]);

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertServiceUnavailable();
    $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile')->assertStatus(202);
    expect($payment->fresh()->status)->toBe('pending');
});

test('token SQL failure retains an unresolved intent without leaking or redispatching token', function () {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    qrisTokenFake();
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection): void {
        if (str_starts_with(strtolower($sql), 'update `payments`')) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Injected token persistence failure'");
        }
    });

    $response = $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServiceUnavailable();
    expect($response->getContent())->not->toContain('test-token', 'SB-Mid-server-test-only');
    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServiceUnavailable();
    expect(Payment::sole()->snap_token)->toBeNull();
    expectSameSnapDispatch(2, Payment::sole());
});

test('intent insertion failure rolls back initial freeze before any external request', function () {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $before = $order->fresh()->getRawOriginal();
    DB::connection()->beforeExecuting(function (string $sql, array $bindings, Connection $connection): void {
        if (str_starts_with(strtolower($sql), 'insert into `payments`')) {
            $connection->getPdo()->exec("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Injected intent insertion failure'");
        }
    });

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServiceUnavailable();
    expect($order->fresh()->getRawOriginal())->toBe($before);
    $this->assertDatabaseCount('payments', 0);
    Http::assertNothingSent();
});

test('a simulated crash after local intent commit is retried for the same intent, never a replacement', function () {
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $calls = 0;
    Http::fake(['https://app.sandbox.midtrans.com/snap/v1/transactions' => function () use (&$calls) {
        if (++$calls === 1) {
            throw new RuntimeException('Simulated process failure after intent commit');
        }

        return Http::response(['token' => 'test-token', 'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v4/redirection/test-token'], 201);
    }]);

    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertServerError();
    $reference = Payment::sole()->payment_reference;
    $this->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertCreated();
    expect(Payment::sole()->payment_reference)->toBe($reference);
    expect(Payment::sole()->status)->toBe('pending');
    expect(Payment::sole()->snap_token)->toBe('test-token');
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('unsupported or contradictory verified provider state alerts manual review without financial rewrites', function (bool $accepted) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    $sequence = Http::sequence();
    if ($accepted) {
        $sequence->push(qrisProviderStatus($payment));
    }
    $sequence->push(qrisProviderStatus($payment, ['transaction_status' => 'refund']));
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => $sequence]);
    if ($accepted) {
        $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();
    }
    $before = [DB::table('payments')->get()->toJson(), DB::table('orders')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()];
    Log::spy();

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertStatus($accepted ? 409 : 202);

    Log::shouldHaveReceived('warning')->with('QRIS requires manual reconciliation.', Mockery::on(fn (array $context): bool => $context['payment_id'] === $payment->id && ! str_contains(json_encode($context), 'test-token') && ! str_contains(json_encode($context), 'SB-Mid-server-test-only')))->atLeast()->once();
    expect([DB::table('payments')->get()->toJson(), DB::table('orders')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()])->toBe($before);
})->with([false, true]);

test('webhook signatures use exact raw JSON strings before Laravel trimming', function (string $field, int $status) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    $body = qrisNotification($payment);
    $body[$field] = ' '.$body[$field].' ';
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);

    $this->postJson('/api/payments/midtrans/notifications', $body)->assertStatus($status);

    Http::assertNothingSent();
    expect($payment->fresh()->status)->toBe('pending');
})->with([['gross_amount', 400], ['status_code', 400], ['order_id', 403], ['signature_key', 403]]);

test('malformed raw JSON notifications return controlled 400 without provider or financial writes', function (string $body) {
    qrisPaymentUser();

    $this->call('POST', '/api/payments/midtrans/notifications', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], $body)->assertStatus(400);

    Http::assertNothingSent();
    $this->assertDatabaseCount('payments', 0);
})->with(['not-json', 'null', '{"order_id":']);

test('signed notification gross must itself match frozen IDR even if current provider status matches', function (string $gross) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment, ['gross_amount' => $gross]))->assertConflict();

    expect($payment->fresh()->status)->toBe('pending');
    $this->assertDatabaseCount('cash_transactions', 0);
    Http::assertNothingSent();
})->with(['184801.00', '184800.01']);

test('reconciliation forbids client financial input before HTTP verification', function () {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);

    $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile', ['amount' => 1])->assertUnprocessable();

    Http::assertSentCount(1);
    expect($payment->fresh()->status)->toBe('pending');
});

test('late verified settlement after expiry accepts that attempt only without a competing live intent', function (bool $competing) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::sequence()
        ->push(qrisProviderStatus($payment, ['transaction_status' => 'expire']))->push(qrisProviderStatus($payment))]);
    $this->postJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id.'/reconcile')->assertOk();
    if ($competing) {
        $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'qris'])->assertCreated();
    }
    Log::spy();

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertStatus($competing ? 409 : 200);

    expect(CashTransaction::count())->toBe($competing ? 0 : 1);
    expect($payment->fresh()->status)->toBe($competing ? 'expired' : 'success');
    if ($competing) {
        Log::shouldHaveReceived('warning')->with('QRIS requires manual reconciliation.', Mockery::on(fn (array $context): bool => $context['payment_id'] === $payment->id))->once();
    }
})->with([false, true]);

test('accepted QRIS cannot repair deleted gross history or be downgraded by later current pending', function (bool $missingLedger) {
    $actor = qrisPaymentUser();
    $payment = qrisInitiate($this, $actor);
    Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::sequence()
        ->push(qrisProviderStatus($payment))->push(qrisProviderStatus($payment, ['transaction_status' => $missingLedger ? 'settlement' : 'pending']))]);
    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();
    if ($missingLedger) {
        CashTransaction::query()->delete();
    }
    $before = DB::table('payments')->get()->toJson();

    $this->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertConflict();

    expect(DB::table('payments')->get()->toJson())->toBe($before);
    expect(CashTransaction::count())->toBe($missingLedger ? 0 : 1);
    expect($payment->order->fresh()->status)->toBe('completed');
})->with([false, true]);

test('detail checkout cash QRIS gross and receipt all use the PB1 on subtotal plus service bill', function () {
    $actor = qrisPaymentUser();
    $cashOrder = cashPaymentOrder($actor);
    $qrisOrder = cashPaymentOrder($actor);
    $expected = ['subtotal' => 160000, 'service_charge' => 8000, 'tax' => 16800, 'total' => 184800];

    $detail = $this->actingAs($actor, 'sanctum')->getJson('/api/orders/'.$qrisOrder->id)->assertOk();
    expect($detail->json('data.bill'))->toMatchArray($expected + ['tax_basis' => 'subtotal_plus_service_charge']);
    $checkout = $this->getJson('/api/cashier/checkout')->assertOk();
    expect(collect($checkout->json('data'))->firstWhere('id', $qrisOrder->id)['bill_preview'])->toBe($detail->json('data.bill'));

    $cash = $this->postJson('/api/orders/'.$cashOrder->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])
        ->assertCreated()->assertJsonPath('data.payment.amount', 184800)->assertJsonPath('data.payment.change_amount', 15200);
    $this->getJson('/api/payments/'.$cash->json('data.payment.id').'/receipt')->assertOk()
        ->assertJsonPath('data.totals.tax', 16800)->assertJsonPath('data.totals.total', 184800);

    qrisTokenFake();
    $this->postJson('/api/orders/'.$qrisOrder->id.'/payments', ['method' => 'qris'])->assertCreated()
        ->assertJsonPath('data.quote.tax', 16800)->assertJsonPath('data.quote.total', 184800);
    Http::assertSent(fn ($request) => $request['transaction_details']['gross_amount'] === 184800);
    $this->assertDatabaseHas('orders', ['id' => $qrisOrder->id] + $expected);
    $this->assertDatabaseHas('orders', ['id' => $cashOrder->id] + $expected);
});
