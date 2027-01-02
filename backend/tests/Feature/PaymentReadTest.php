<?php

use App\Models\CashCategory;
use App\Models\CashTransaction;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Table;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

require_once dirname(__DIR__).'/PaymentReadFixtures.php';

uses(RefreshDatabase::class);

test('financial reads allow active cashier admin accountant with independent required permissions', function (string $role) {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $creator = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $creator);
    $actor = cashPaymentUser($role);
    Http::fake([]);

    // UC-28 untuk ketiga role; ringkasan kas (UC-18, dua path terakhir) hanya Admin dan Akuntan.
    foreach (paymentReadPaths($payment) as $index => $path) {
        $this->actingAs($actor, 'sanctum')->getJson($path)->assertStatus($role === 'kasir' && $index >= 2 ? 403 : 200);
    }
    Http::assertNothingSent();
    if ($role === 'akuntan') {
        $this->postJson('/api/orders/'.$payment->order_id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertForbidden();
        $this->getJson('/api/orders/'.$payment->order_id.'/payments/'.$payment->id)->assertForbidden();
    }
})->with(['kasir', 'admin', 'akuntan']);

test('financial reads reject wrong roles inactive users and missing each permission without Admin bypass', function (string $role, ?string $missing, bool $active) {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $creator = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $creator);
    $actor = cashPaymentUser($role, $active);
    $actor->role->permissions()->sync(Permission::pluck('id'));
    if ($missing !== null) {
        $actor->role->permissions()->detach(Permission::where('name', $missing)->value('id'));
    }

    foreach (paymentReadPaths($payment) as $index => $path) {
        $status = $active && $missing === 'manage_cash_transactions' && $index < 2 ? 200 : 403;
        $this->actingAs($actor, 'sanctum')->getJson($path)->assertStatus($status);
    }
})->with([
    ['runner', null, true], ['dapur', null, true], ['gudang', null, true],
    ['kasir', null, false], ['admin', null, false], ['akuntan', null, false],
    ['kasir', 'manage_orders', true], ['kasir', 'manage_payments', true], ['kasir', 'manage_cash_transactions', true],
    ['admin', 'manage_orders', true], ['admin', 'manage_payments', true], ['admin', 'manage_cash_transactions', true],
    ['akuntan', 'manage_orders', true], ['akuntan', 'manage_payments', true], ['akuntan', 'manage_cash_transactions', true],
]);

test('financial reads remain local and preserve all financial catalog inventory and hold records', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor, 'qris');
    $runner = cashPaymentUser('runner');
    $reader = cashPaymentUser('akuntan');
    $table = tableHoldTable();
    $this->actingAs($runner, 'sanctum')->postJson('/api/tables/'.$table->id.'/hold')->assertCreated();
    CashTransaction::query()->update(['description' => 'NEVER-EXPOSE-PRIVATE-PROVIDER-DATA']);
    $snapshot = fn (): array => array_map(fn (string $table): string => DB::table($table)->get()->toJson(),
        ['orders', 'order_items', 'payments', 'cash_transactions', 'cash_categories', 'payment_methods', 'products', 'ingredients', 'tables', 'cache', 'cache_locks']);
    $before = $snapshot();
    Http::fake([]);
    config(['services.midtrans_sandbox' => [], 'app.key' => 'base64:'.base64_encode(str_repeat('n', 32))]);
    $queries = [];
    DB::listen(function ($event) use (&$queries): void {
        $queries[] = strtolower($event->sql);
    });

    foreach (paymentReadPaths($payment) as $path) {
        $response = $this->actingAs($reader, 'sanctum')->getJson($path)->assertOk();
        expect($response->getContent())->not->toContain('snap_token', 'signature_key', 'SB-Mid-server', 'NEVER-EXPOSE-PRIVATE-PROVIDER-DATA');
    }

    expect($snapshot())->toBe($before);
    foreach ($queries as $query) {
        expect(str_starts_with($query, 'select') || str_starts_with($query, 'savepoint') || str_starts_with($query, 'release savepoint'))->toBeTrue($query);
    }
    Http::assertNothingSent();
});

test('receipt represents legitimately deleted cashier and table as null without inventing labels', function () {
    $cashier = qrisPaymentUser();
    $runner = cashPaymentUser('runner');
    $order = cashPaymentOrder($runner, 3500, ['order_type' => 'dine_in']);
    $this->actingAs($cashier, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 4043])->assertCreated();
    $payment = Payment::sole();
    $cashier->delete();
    Table::find($order->table_id)->delete();

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum')->getJson('/api/payments/'.$payment->id.'/receipt')->assertOk()
        ->assertJsonPath('data.payment.cashier', null)->assertJsonPath('data.order.table', null)->assertJsonPath('data.totals.total', 4043);
});

test('summary exposes contradictory or missing financial facts instead of hiding recorded successes', function (string $broken) {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor);
    match ($broken) {
        'missing gross' => CashTransaction::query()->delete(),
        'amount' => CashTransaction::query()->update(['amount' => 1]),
        'completion' => DB::table('orders')->where('id', $payment->order_id)->update(['status' => 'served']),
        'hybrid links' => CashTransaction::query()->update(['fee_payment_id' => $payment->id]),
    };

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $response = $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.recorded_success.cash.amount', 4043)->assertJsonPath('data.accepted_sales.total.count', 0)
        ->assertJsonPath('data.anomalies.inconsistent_success_count', 1)->assertJsonPath('data.net.final_fee_adjusted', null);
    if ($broken === 'missing gross') {
        $response->assertJsonPath('data.anomalies.missing_gross_count', 1);
    }
    if ($broken === 'hybrid links') {
        $response->assertJsonPath('data.ledger.income', 4043)->assertJsonPath('data.anomalies.invalid_ledger_link_count', 1);
        $this->getJson('/api/finance/transactions')->assertOk()->assertJsonPath('data.0.link_kind', 'CONFLICT');
    }
})->with(['missing gross', 'amount', 'completion', 'hybrid links']);

test('completed without success and undated success remain explicit date scoped anomalies', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    cashPaymentOrder($actor, attributes: ['status' => 'completed']);
    $payment = readAcceptedPayment($this, $actor);
    DB::table('payments')->where('id', $payment->id)->update(['paid_at' => null]);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.anomalies.completed_without_success_count', 1)
        ->assertJsonPath('data.anomalies.inconsistent_success_count', 1)->assertJsonPath('data.recorded_success.cash.count', 1);
});

test('date filters use inclusive application calendar days exclusive next midnight and distinguish attempt from sale dates', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $dates = ['2026-11-09 23:59:59', '2026-11-10 00:00:00', '2026-11-10 23:59:59', '2026-11-11 00:00:00'];
    $payments = [];
    foreach ($dates as $date) {
        $payment = readAcceptedPayment($this, $actor);
        DB::table('payments')->where('id', $payment->id)->update(['paid_at' => $date, 'created_at' => $date]);
        DB::table('orders')->where('id', $payment->order_id)->update(['completed_at' => $date]);
        DB::table('cash_transactions')->where('payment_id', $payment->id)->update(['transacted_at' => $date]);
        $payments[] = $payment;
    }
    config(['app.timezone' => 'Asia/Jakarta']);

    $history = $this->getJson('/api/payments/history?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('meta.total', 2)->assertJsonPath('timezone', 'Asia/Jakarta');
    expect(array_column($history->json('data'), 'id'))->toBe([$payments[2]->id, $payments[1]->id]);
    $this->getJson('/api/payments/'.$payments[1]->id.'/receipt')->assertOk()->assertJsonPath('data.payment.paid_at', '2026-11-09T17:00:00.000000Z');
    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('data.accepted_sales.total.amount', 8086);
    $this->getJson('/api/finance/transactions?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('meta.total', 2);
    DB::table('payments')->where('id', $payments[1]->id)->update(['created_at' => '2026-11-09 12:00:00']);
    $this->getJson('/api/payments/history?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('meta.total', 1);
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('data.accepted_sales.total.count', 2);
});

test('query round trips remain bounded when payment attempts ledger rows and categories grow', function (string $path) {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    readAcceptedPayment($this, $actor);
    $reader = cashPaymentUser('akuntan');
    $phase = 1;
    $counts = [1 => 0, 2 => 0];
    DB::listen(function () use (&$phase, &$counts): void {
        if ($phase > 0) {
            $counts[$phase]++;
        }
    });
    $this->actingAs($reader, 'sanctum')->getJson($path)->assertOk();
    $phase = 0;
    for ($i = 0; $i < 10; $i++) {
        $payment = readAcceptedPayment($this, $actor);
        Payment::create(['order_id' => $payment->order_id, 'payment_method_id' => $payment->payment_method_id, 'status' => 'failed', 'amount' => 4043, 'payment_reference' => fake()->uuid()]);
        $category = CashCategory::create(['name' => 'Expense '.$i, 'type' => 'out']);
        CashTransaction::create(['cash_category_id' => $category->id, 'amount' => 1, 'transacted_at' => now()]);
    }
    $this->actingAs($reader, 'sanctum');
    $phase = 2;

    $this->getJson($path)->assertOk();

    expect($counts[2])->toBeLessThanOrEqual($counts[1]);
})->with(['/api/payments/history?per_page=100', '/api/finance/transactions?per_page=100', '/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10']);

test('fee entries remain unverified when their QRIS sale is outside the report period', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor, 'qris');
    DB::table('payments')->where('id', $payment->id)->update(['paid_at' => '2026-11-09 12:00:00']);
    DB::table('orders')->where('id', $payment->order_id)->update(['completed_at' => '2026-11-09 12:00:00']);
    CashTransaction::query()->update(['transacted_at' => '2026-11-09 12:00:00']);
    $category = CashCategory::create(['name' => 'Fee recorded later', 'type' => 'out']);
    CashTransaction::create(['cash_category_id' => $category->id, 'fee_payment_id' => $payment->id, 'amount' => 100, 'transacted_at' => now()]);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.accepted_sales.total.count', 0)->assertJsonPath('data.ledger.known_net', -100)
        ->assertJsonPath('data.provider_fees.status', 'UNKNOWN')->assertJsonPath('data.net.status', 'PROVISIONAL')
        ->assertJsonPath('data.net.final_fee_adjusted', null);
});

test('multiple historical items and failed attempts never multiply accepted sales or gross income', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor, 3500);
    $product = Product::create(['name' => 'Second line', 'category_id' => Product::first()->category_id, 'price' => 888888]);
    $order->items()->create(['product_id' => $product->id, 'unit_price' => 100, 'quantity' => 2]);
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 5000])->assertCreated();
    $payment = Payment::sole();
    foreach (['failed', 'expired', 'failed'] as $status) {
        Payment::create(['order_id' => $order->id, 'payment_method_id' => $payment->payment_method_id, 'amount' => 4274, 'status' => $status, 'payment_reference' => fake()->uuid()]);
    }

    $this->getJson('/api/payments/'.$payment->id.'/receipt')->assertOk()->assertJsonCount(2, 'data.items')->assertJsonPath('data.totals.total', 4274);
    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.accepted_sales.total.count', 1)->assertJsonPath('data.accepted_sales.total.amount', 4274)->assertJsonPath('data.ledger.income', 4274);
    $this->getJson('/api/payments/history')->assertOk()->assertJsonPath('meta.total', 4);
});

test('pending-after-success and insufficient stored cash tender are integrity conflicts not successful receipts', function (bool $pending) {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor);
    if ($pending) {
        Payment::create(['order_id' => $payment->order_id, 'payment_method_id' => $payment->payment_method_id, 'amount' => 4043, 'status' => 'pending', 'payment_reference' => 'CONTRADICTORY-PENDING']);
    } else {
        DB::table('payments')->where('id', $payment->id)->update(['tendered_amount' => 0]);
    }

    $this->getJson('/api/payments/'.$payment->id.'/receipt')->assertConflict();
    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.recorded_success.cash.count', 1)->assertJsonPath('data.accepted_sales.total.count', 0)->assertJsonPath('data.anomalies.inconsistent_success_count', 1);
})->with([true, false]);

test('unrepresentable MySQL unsigned financial totals conflict instead of becoming rounded floats or saturated integers', function (string $path) {
    $actor = qrisPaymentUser();
    $category = CashCategory::create(['name' => 'Overflow guard', 'type' => 'in']);
    DB::table('cash_transactions')->insert(['cash_category_id' => $category->id, 'amount' => '18446744073709551615', 'transacted_at' => '2026-11-10 12:00:00']);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum')->getJson($path)->assertConflict();
})->with(['/api/finance/transactions', '/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10']);

test('negative recorded net and legacy method history remain visible without enabling new methods', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $order = cashPaymentOrder($actor);
    $method = PaymentMethod::create(['name' => 'Legacy card', 'type' => 'card', 'is_active' => false]);
    Payment::create(['order_id' => $order->id, 'payment_method_id' => $method->id, 'status' => 'failed', 'amount' => 3500, 'payment_reference' => 'LEGACY-CARD']);
    $category = CashCategory::create(['name' => 'Recorded expense', 'type' => 'out']);
    CashTransaction::create(['cash_category_id' => $category->id, 'amount' => 1000, 'transacted_at' => now()]);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum')->getJson('/api/payments/history?method=card')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.method.is_active', false);
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()->assertJsonPath('data.ledger.known_net', -1000)->assertJsonPath('data.net.status', 'RECORDED');
});

test('guests and malformed numeric receipt IDs cannot inspect financial history', function () {
    foreach (['/api/payments/history', '/api/payments/1/receipt', '/api/finance/summary', '/api/finance/transactions'] as $path) {
        $this->getJson($path)->assertUnauthorized();
    }
    $this->actingAs(qrisPaymentUser(), 'sanctum')->getJson('/api/payments/1suffix/receipt')->assertNotFound();
});

test('history includes every attempt with database filtered deterministic pagination and no secrets', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $accepted = readAcceptedPayment($this, $actor);
    foreach (['failed', 'expired', 'pending'] as $status) {
        Payment::create(['order_id' => $accepted->order_id, 'payment_method_id' => $accepted->payment_method_id, 'amount' => 4043,
            'status' => $status, 'payment_reference' => 'HISTORY-'.$status, 'snap_token' => 'NEVER-EXPOSE-TOKEN']);
    }

    $page = $this->getJson('/api/payments/history?per_page=2')->assertOk()->assertJsonPath('meta.total', 4)->assertJsonCount(2, 'data');
    expect(array_column($page->json('data'), 'status'))->toBe(['pending', 'expired']);
    expect($page->getContent())->not->toContain('NEVER-EXPOSE-TOKEN', 'snap_token', 'server_key');
    $this->getJson('/api/payments/history?status=failed&method=cash&order_id='.$accepted->order_id.'&date_from=2026-11-10&date_to=2026-11-10')
        ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.reference', 'HISTORY-failed');
    $this->getJson('/api/payments/history?status=success&page=1')->assertOk()->assertJsonPath('data.0.id', $accepted->id);
    $this->getJson('/api/payments/history?page=2&per_page=2')->assertOk()->assertJsonPath('data.1.id', $accepted->id);
});

test('relational cash and QRIS receipts use frozen amounts and historical prices after deactivation', function (string $method) {
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor, $method);
    Product::query()->update(['name' => 'Current label', 'price' => 999999, 'is_active' => false, 'is_available' => false]);
    PaymentMethod::query()->update(['is_active' => false]);
    CashCategory::query()->update(['is_active' => false]);
    Http::fake([]);

    $receipt = $this->getJson('/api/payments/'.$payment->id.'/receipt')->assertOk()
        ->assertJsonPath('data.items.0.product_name', 'Current label')->assertJsonPath('data.items.0.unit_price', 3500)
        ->assertJsonPath('data.items.0.subtotal', 3500)->assertJsonPath('data.totals.subtotal', 3500)
        ->assertJsonPath('data.totals.service_charge', 175)->assertJsonPath('data.totals.tax', 368)
        ->assertJsonPath('data.totals.total', 4043)->assertJsonPath('data.payment.amount', 4043)
        ->assertJsonPath('data.labels.historically_immutable', false);
    if ($method === 'cash') {
        $receipt->assertJsonPath('data.payment.tendered_amount', 200000)->assertJsonPath('data.payment.change_amount', 195957);
    } else {
        $receipt->assertJsonPath('data.fee.status', 'UNKNOWN')->assertJsonPath('data.fee.amount', null);
    }
    Http::assertNothingSent();
})->with(['cash', 'qris']);

test('receipts reject pending failed expired and inconsistent success facts without repair', function (string $broken) {
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor);
    match ($broken) {
        'pending', 'failed', 'expired' => DB::table('payments')->where('id', $payment->id)->update(['status' => $broken]),
        'order' => DB::table('orders')->where('id', $payment->order_id)->update(['status' => 'served']),
        'completion' => DB::table('orders')->where('id', $payment->order_id)->update(['completed_at' => null]),
        'quote' => DB::table('orders')->where('id', $payment->order_id)->update(['tax' => 351]),
        'items' => DB::table('order_items')->where('order_id', $payment->order_id)->update(['unit_price' => 3501]),
        'change' => DB::table('payments')->where('id', $payment->id)->update(['change_amount' => 1]),
        'reference' => DB::table('payments')->where('id', $payment->id)->update(['payment_reference' => '']),
        'gross missing' => CashTransaction::query()->delete(),
        'gross amount' => CashTransaction::query()->update(['amount' => 1]),
        'gross category' => CashCategory::query()->update(['type' => 'out']),
    };
    $before = [DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()];

    $this->getJson('/api/payments/'.$payment->id.'/receipt')->assertConflict();

    expect([DB::table('orders')->get()->toJson(), DB::table('payments')->get()->toJson(), DB::table('cash_transactions')->get()->toJson()])->toBe($before);
})->with(['pending', 'failed', 'expired', 'order', 'completion', 'quote', 'items', 'change', 'reference', 'gross missing', 'gross amount', 'gross category']);

test('summary separates accepted sales recorded ledger and unknowable final QRIS fee net without attempt multiplication', function () {
    $this->travelTo(new DateTimeImmutable('2026-11-10 12:00:00 UTC'));
    $actor = qrisPaymentUser();
    $cash = readAcceptedPayment($this, $actor);
    $qris = readAcceptedPayment($this, $actor, 'qris');
    foreach (['failed', 'expired', 'failed'] as $status) {
        Payment::create(['order_id' => $cash->order_id, 'payment_method_id' => $cash->payment_method_id,
            'status' => $status, 'amount' => 4043, 'payment_reference' => fake()->uuid()]);
    }
    $category = CashCategory::create(['name' => 'Operational recorded', 'type' => 'out', 'is_active' => false]);
    CashTransaction::create(['cash_category_id' => $category->id, 'amount' => 1000, 'transacted_at' => now()]);
    $feeCategory = CashCategory::create(['name' => 'Biaya Midtrans', 'type' => 'out']);
    CashTransaction::create(['cash_category_id' => $feeCategory->id, 'fee_payment_id' => $qris->id, 'amount' => 0,
        'description' => 'verified fee 0: arbitrary text is not evidence', 'transacted_at' => now()]);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10')->assertOk()
        ->assertJsonPath('data.accepted_sales.cash.amount', 4043)->assertJsonPath('data.accepted_sales.qris.amount', 4043)
        ->assertJsonPath('data.accepted_sales.total.count', 2)->assertJsonPath('data.accepted_sales.total.amount', 8086)
        ->assertJsonPath('data.ledger.income', 8086)->assertJsonPath('data.ledger.expenses', 1000)
        ->assertJsonPath('data.ledger.known_net', 7086)->assertJsonPath('data.provider_fees.status', 'UNKNOWN')
        ->assertJsonPath('data.provider_fees.verified_amount', null)->assertJsonPath('data.net.final_fee_adjusted', null)
        ->assertJsonPath('data.net.status', 'PROVISIONAL')->assertJsonPath('data.net.bank_payout_verified', false);
});

test('ledger pages distinguish gross fee and unrelated entries including inactive category and payment filtering', function () {
    $actor = qrisPaymentUser();
    $payment = readAcceptedPayment($this, $actor, 'qris');
    $category = CashCategory::create(['name' => 'Fee recorded only', 'type' => 'out', 'is_active' => false]);
    CashTransaction::create(['cash_category_id' => $category->id, 'fee_payment_id' => $payment->id, 'amount' => 100, 'transacted_at' => now()]);
    CashTransaction::create(['cash_category_id' => $category->id, 'amount' => 200, 'transacted_at' => now()]);

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum');
    $this->getJson('/api/finance/transactions?payment_id='.$payment->id)->assertOk()->assertJsonPath('meta.total', 2);
    $this->getJson('/api/finance/transactions?category_id='.$category->id.'&direction=out&per_page=1')->assertOk()
        ->assertJsonPath('meta.total', 2)->assertJsonPath('data.0.link_kind', 'OTHER')
        ->assertJsonPath('data.0.category.is_active', false);
});

test('financial filters reject unsafe dates enums identifiers pagination and reversed ranges', function (string $path, array $query) {
    qrisPaymentUser();
    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum')->getJson($path.'?'.http_build_query($query))->assertUnprocessable();
})->with([
    ['/api/payments/history', ['status' => 'settlement']], ['/api/payments/history', ['method' => 'anything']],
    ['/api/payments/history', ['date_from' => '2026-02-31']], ['/api/payments/history', ['order_id' => '1 OR 1=1']],
    ['/api/payments/history', ['per_page' => 101]], ['/api/payments/history', ['page' => 0]],
    ['/api/finance/summary', []], ['/api/finance/summary', ['date_from' => '2026-11-11', 'date_to' => '2026-11-10']],
    ['/api/finance/transactions', ['direction' => 'income']], ['/api/finance/transactions', ['category_id' => -1]],
    ['/api/finance/transactions', ['payment_id' => [1]]], ['/api/finance/transactions', ['per_page' => 0]],
]);
