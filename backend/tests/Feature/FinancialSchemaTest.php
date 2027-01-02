<?php

use App\Models\CashCategory;
use App\Models\CashTransaction;
use App\Models\Category;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function financialOrder(array $attributes = []): Order
{
    $creator = User::create([
        'name' => 'Financial fixture', 'email' => fake()->unique()->safeEmail(),
        'password' => 'password', 'is_active' => true,
    ]);

    return Order::create(array_merge([
        'order_number' => 'FIN-'.Str::uuid(), 'runner_id' => $creator->id,
        'customer_name' => 'Financial customer', 'status' => Order::STATUS_SERVED,
    ], $attributes));
}

function financialPayment(Order $order, string $status = 'success'): Payment
{
    $method = PaymentMethod::create(['name' => 'Financial cash', 'type' => 'cash', 'is_active' => true]);

    return Payment::create([
        'order_id' => $order->id, 'payment_method_id' => $method->id,
        'amount' => 11500, 'status' => $status, 'payment_reference' => 'FIN-'.Str::uuid(),
    ]);
}

function financialLedger(array $attributes = []): CashTransaction
{
    $category = CashCategory::firstOrCreate(['name' => 'Financial income'], ['type' => 'in', 'is_active' => true]);

    return CashTransaction::create(array_merge([
        'cash_category_id' => $category->id, 'amount' => 11500, 'transacted_at' => now(),
    ], $attributes));
}

function financialConstraint(Closure $operation, int $mysqlCode, string $constraint): void
{
    expect($operation)->toThrow(function (QueryException $exception) use ($mysqlCode, $constraint) {
        expect($exception->errorInfo[1])->toBe($mysqlCode);
        expect($exception->getMessage())->toContain($constraint);
    });
}

test('stored service charge defaults to zero without freezing or repricing an order', function () {
    $order = financialOrder()->fresh();

    expect($order->service_charge)->toBe(0);
    expect($order->total)->toBe(0);
    expect($order->status)->toBe(Order::STATUS_SERVED);
    $this->assertDatabaseCount('payments', 0);
});

test('generated order total includes stored service tax and discount and follows updates', function () {
    $order = financialOrder(['subtotal' => 10000, 'discount' => 1000, 'service_charge' => 450, 'tax' => 900]);

    expect($order->fresh()->total)->toBe(10350);
    expect($order->fresh()->service_charge)->toBe(450);

    $order->update(['service_charge' => 700]);

    expect($order->fresh()->total)->toBe(10600);
});

test('mysql rejects a second successful payment without removing the first', function () {
    $order = financialOrder();
    $payment = financialPayment($order);

    financialConstraint(fn () => financialPayment($order), 1062, 'payments_settled_order_id_unique');

    $this->assertDatabaseCount('payments', 1);
    $this->assertModelExists($payment);
    expect((int) $payment->fresh()->settled_order_id)->toBe($order->id);
});

test('non success attempts keep null generated keys alongside the accepted payment', function () {
    $order = financialOrder();
    foreach (['pending', 'pending', 'failed', 'failed', 'expired', 'expired'] as $status) {
        financialPayment($order, $status);
    }
    financialPayment($order);

    expect(DB::table('payments')->where('order_id', $order->id)->whereNull('settled_order_id')->count())->toBe(6);
    $this->assertDatabaseCount('payments', 7);
});

test('promoting another attempt to success is rejected by the generated unique key', function () {
    $order = financialOrder();
    financialPayment($order);
    $attempt = financialPayment($order, 'pending');

    financialConstraint(fn () => $attempt->update(['status' => 'success']), 1062, 'payments_settled_order_id_unique');

    expect($attempt->fresh()->status)->toBe('pending');
});

test('different orders may each have a successful payment', function () {
    financialPayment(financialOrder());
    financialPayment(financialOrder());

    $this->assertDatabaseCount('payments', 2);
});

test('payment attempts restrict parent deletion including creator cascades', function (string $parent, string $status) {
    $order = financialOrder();
    $payment = financialPayment($order, $status);
    $record = match ($parent) {
        'order' => $order,
        'creator' => $order->runner,
        'method' => $payment->paymentMethod,
    };
    $constraint = $parent === 'method' ? 'payments_payment_method_id_foreign' : 'payments_order_id_foreign';

    financialConstraint(fn () => $record->delete(), 1451, $constraint);

    $this->assertModelExists($record);
    $this->assertModelExists($payment);
})->with(['order', 'creator', 'method'])->with(['pending', 'failed', 'expired', 'success']);

test('referenced products survive deletion while unrelated products remain deletable', function () {
    $category = Category::create(['name' => 'Financial menu', 'is_active' => true]);
    $product = Product::create(['category_id' => $category->id, 'name' => 'Retained dish', 'price' => 10000]);
    $unused = Product::create(['category_id' => $category->id, 'name' => 'Unused dish', 'price' => 500]);
    $order = financialOrder();
    $item = $order->items()->create(['product_id' => $product->id, 'quantity' => 2, 'unit_price' => 10000]);

    financialConstraint(fn () => $product->delete(), 1451, 'order_items_product_id_foreign');
    $unused->delete();

    $this->assertModelExists($product);
    $this->assertModelExists($item);
    $this->assertModelMissing($unused);
    expect($item->fresh()->subtotal)->toBe(20000);
});

test('gross income and a separately linked fee coexist without sharing the gross link', function () {
    $payment = financialPayment(financialOrder());
    $category = CashCategory::create(['name' => 'Financial provider fees', 'type' => 'out']);
    $gross = financialLedger(['payment_id' => $payment->id]);
    $fee = financialLedger(['cash_category_id' => $category->id, 'fee_payment_id' => $payment->id, 'amount' => 100]);

    expect($gross->fresh()->payment->is($payment))->toBeTrue();
    expect($fee->fresh()->feePayment->is($payment))->toBeTrue();
    expect($gross->fresh()->fee_payment_id)->toBeNull();
    expect($fee->fresh()->payment_id)->toBeNull();
    $this->assertDatabaseCount('cash_transactions', 2);
});

test('each payment link rejects duplicate ledger entries', function (string $link) {
    $payment = financialPayment(financialOrder());
    $entry = financialLedger([$link => $payment->id]);

    financialConstraint(fn () => financialLedger([$link => $payment->id]), 1062, 'cash_transactions_'.$link.'_unique');

    $this->assertDatabaseCount('cash_transactions', 1);
    $this->assertModelExists($entry);
})->with(['payment_id', 'fee_payment_id']);

test('unrelated ledger entries may leave both payment links null', function () {
    $first = financialLedger();
    $second = financialLedger();

    expect($first->fresh()->payment_id)->toBeNull();
    expect($first->fresh()->fee_payment_id)->toBeNull();
    $this->assertModelExists($second);
    $this->assertDatabaseCount('cash_transactions', 2);
});

test('linked ledger rows restrict payment and category deletion', function (string $link, string $parent) {
    $payment = financialPayment(financialOrder());
    $entry = financialLedger([$link => $payment->id]);
    $record = $parent === 'payment' ? $payment : $entry->cashCategory;
    $constraint = $parent === 'payment' ? 'cash_transactions_'.$link.'_foreign' : 'cash_transactions_cash_category_id_foreign';

    financialConstraint(fn () => $record->delete(), 1451, $constraint);

    $this->assertModelExists($record);
    $this->assertModelExists($entry);
    expect((int) $entry->fresh()->getAttribute($link))->toBe($payment->id);
})->with(['payment_id', 'fee_payment_id'])->with(['payment', 'category']);

test('ledger links reject nonexistent payments', function (string $link) {
    financialConstraint(fn () => financialLedger([$link => 999999999]), 1452, 'cash_transactions_'.$link.'_foreign');

    $this->assertDatabaseCount('cash_transactions', 0);
})->with(['payment_id', 'fee_payment_id']);

test('a rejected second success rolls back other writes in the same transaction', function () {
    $order = financialOrder();
    $payment = financialPayment($order);

    financialConstraint(fn () => DB::transaction(function () use ($order, $payment) {
        financialLedger(['payment_id' => $payment->id]);
        financialPayment($order);
    }), 1062, 'payments_settled_order_id_unique');

    $this->assertDatabaseCount('cash_transactions', 0);
    $this->assertDatabaseCount('payments', 1);
});

test('payment seeding provides generic QRIS and preserves CASH without inferring issuer', function () {
    $seed = new ReflectionMethod(DatabaseSeeder::class, 'seedTablesAndPaymentMethods');
    $seed->invoke(new DatabaseSeeder);
    $seed->invoke(new DatabaseSeeder);
    expect(PaymentMethod::where('name', 'QRIS')->where('type', 'qris')->where('is_active', true)->count())->toBe(1);
    expect(PaymentMethod::where('name', 'Rupiah')->where('type', 'cash')->count())->toBe(1);
});

test('seeding adds one Midtrans expense category and preserves existing categories and methods', function () {
    $sales = CashCategory::create(['name' => 'Penjualan', 'type' => 'in', 'is_active' => false]);
    $legacy = CashCategory::create(['name' => 'Legacy category', 'type' => 'out', 'is_active' => false]);
    $method = PaymentMethod::create(['name' => 'Historic method', 'type' => 'transfer', 'is_active' => false]);
    $before = $sales->fresh()->getAttributes();

    /** Exercise category seeding without the root seeder's unrelated fixed role IDs. */
    $seedCategories = new ReflectionMethod(DatabaseSeeder::class, 'seedCashCategories');
    $seedCategories->invoke(new DatabaseSeeder);
    $seedCategories->invoke(new DatabaseSeeder);

    $this->assertDatabaseHas('cash_categories', ['name' => 'Biaya Midtrans', 'type' => 'out', 'is_active' => true]);
    expect(CashCategory::where('name', 'Biaya Midtrans')->count())->toBe(1);
    expect($sales->fresh()->getAttributes())->toBe($before);
    $this->assertModelExists($legacy);
    expect($method->fresh()->is_active)->toBeFalse();
});
