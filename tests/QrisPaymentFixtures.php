<?php

use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\User;
use Illuminate\Support\Facades\Http;

require_once __DIR__.'/CashPaymentFixtures.php';

function qrisPaymentUser(string $role = 'kasir', bool $active = true): User
{
    $user = cashPaymentUser($role, $active);
    $method = PaymentMethod::firstOrCreate(['name' => 'QRIS - BCA'], ['type' => 'qris', 'is_active' => true]);
    config(['app.key' => 'base64:'.base64_encode(str_repeat('q', 32)), 'services.midtrans' => [
        'server_key' => 'SB-Mid-server-test-only', 'merchant_id' => 'TEST-MERCHANT', 'payment_method_id' => $method->id,
    ]]);
    Http::preventStrayRequests();

    return $user;
}

function qrisTokenFake(): void
{
    Http::fake(['https://app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
        'token' => 'test-token', 'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v2/vtweb/test-token',
    ], 201)]);
}

function qrisProviderStatus(Payment $payment, array $changes = []): array
{
    return array_replace([
        'order_id' => $payment->payment_reference, 'gross_amount' => $payment->amount.'.00',
        'currency' => 'IDR', 'payment_type' => 'qris', 'merchant_id' => 'TEST-MERCHANT',
        'transaction_status' => 'settlement', 'status_code' => '200', 'fraud_status' => 'accept',
    ], $changes);
}

function qrisNotification(Payment $payment, array $changes = []): array
{
    $body = array_replace(['order_id' => $payment->payment_reference, 'status_code' => '200', 'gross_amount' => $payment->amount.'.00'], $changes);
    $body['signature_key'] = hash('sha512', $body['order_id'].$body['status_code'].$body['gross_amount'].'SB-Mid-server-test-only');

    return $body;
}

function qrisInitiate($test, User $actor, ?Order $order = null): Payment
{
    $order ??= cashPaymentOrder($actor);
    qrisTokenFake();
    $test->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertCreated();

    return $order->payments()->sole();
}

/** Setiap kirim ulang harus membawa order_id dan nominal payment yang sama. */
function expectSameSnapDispatch(int $count, Payment $payment): void
{
    Http::assertSentCount($count);
    expect(Http::recorded()->map(fn (array $pair) => $pair[0]['transaction_details'])->unique()->values()->all())
        ->toBe([['order_id' => $payment->payment_reference, 'gross_amount' => $payment->amount]]);
}
