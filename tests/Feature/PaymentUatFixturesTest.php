<?php

use App\Models\CashCategory;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

function paymentUatSetup(): array
{
    $actor = tableHoldUser('kasir');
    $actor->update(['email' => 'kasir@pos.com']);
    [$product, $ingredient] = tableHoldMenu();
    $product->update(['name' => 'Nasi Uduk']);

    return [$actor, $product, $ingredient];
}

function seedPaymentUat(): void
{
    (new ReflectionMethod(DatabaseSeeder::class, 'seedPaymentUatOrders'))->invoke(new DatabaseSeeder);
}

test('payment fixtures are local only and additive seeding preserves existing table capacity', function () {
    expect((new ReflectionMethod(DatabaseSeeder::class, 'paymentUatEnabled'))->invoke(new DatabaseSeeder))->toBeFalse();
    $table = tableHoldTable();
    $table->update(['capacity' => 99]);
    PaymentMethod::create(['name' => 'Existing cash', 'type' => 'cash']);
    PaymentMethod::create(['name' => 'Existing transfer', 'type' => 'transfer']);
    (new ReflectionMethod(DatabaseSeeder::class, 'seedTablesAndPaymentMethods'))->invoke(new DatabaseSeeder);
    expect($table->fresh()->capacity)->toBe(99);
    expect(PaymentMethod::where('type', 'cash')->count())->toBe(1);
    expect(PaymentMethod::where('type', 'transfer')->count())->toBe(1);
});

test('two served unpaid fixtures reserve stock once and leave fees provisional on repeat', function () {
    [$actor, $product, $ingredient] = paymentUatSetup();
    seedPaymentUat();
    $before = Order::orderBy('id')->get()->toJson();
    seedPaymentUat();
    expect(Order::orderBy('id')->get()->toJson())->toBe($before);
    expect(Order::pluck('customer_name')->all())->toBe(['POS UAT CASH', 'POS UAT QRIS']);
    foreach (Order::with('items')->get() as $order) {
        expect($order->status)->toBe('served');
        expect($order->order_type)->toBe('takeaway');
        expect($order->items->sole()->unit_price)->toBe(25000);
        expect($order->subtotal)->toBe(25000);
        expect($order->service_charge + $order->tax + $order->discount)->toBe(0);
    }
    expect((string) $ingredient->fresh()->stock)->toBe('9.00');
    $this->assertDatabaseCount('payments', 0);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('settled fixture stays unchanged while explicit reseeding creates one fresh successor', function () {
    [$actor, $product, $ingredient] = paymentUatSetup();
    PaymentMethod::create(['name' => 'Cash fixture', 'type' => 'cash', 'is_active' => true]);
    CashCategory::create(['name' => 'Penjualan', 'type' => 'in', 'is_active' => true]);
    seedPaymentUat();
    $cash = Order::where('customer_name', 'POS UAT CASH')->sole();
    $this->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$cash->id.'/payments', ['method' => 'cash', 'tendered_amount' => 30000])->assertCreated();
    $before = $cash->fresh()->getAttributes();
    seedPaymentUat();
    expect($cash->fresh()->getAttributes())->toBe($before);
    expect(Order::where('status', 'served')->count())->toBe(2);
    expect(Order::count())->toBe(3);
    expect((string) $ingredient->fresh()->stock)->toBe('8.50');
    $this->assertDatabaseCount('payments', 1);
    $this->assertDatabaseCount('cash_transactions', 1);
});

test('pending QRIS history blocks replacement and remains unchanged', function () {
    paymentUatSetup();
    seedPaymentUat();
    $order = Order::where('customer_name', 'POS UAT QRIS')->sole();
    $method = PaymentMethod::create(['name' => 'QRIS', 'type' => 'qris', 'is_active' => true]);
    $payment = Payment::create(['order_id' => $order->id, 'payment_method_id' => $method->id, 'amount' => 25000, 'status' => 'pending', 'payment_reference' => 'TEST-PENDING-UAT']);
    $before = $payment->fresh()->getAttributes();
    expect(fn () => seedPaymentUat())->toThrow(HttpException::class);
    expect($payment->fresh()->getAttributes())->toBe($before);
    $this->assertDatabaseCount('orders', 2);
});

test('insufficient aggregate stock rolls back both new fixtures', function () {
    [$actor, $product, $ingredient] = paymentUatSetup();
    $ingredient->update(['stock' => '0.50']);
    expect(fn () => seedPaymentUat())->toThrow(ValidationException::class);
    $this->assertDatabaseCount('orders', 0);
    $this->assertDatabaseCount('order_items', 0);
    expect((string) $ingredient->fresh()->stock)->toBe('0.50');
});
