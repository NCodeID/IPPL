<?php

use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\Http;

require_once __DIR__.'/QrisPaymentFixtures.php';

function readAcceptedPayment($test, User $actor, string $method = 'cash', int $subtotal = 3500): Payment
{
    $order = cashPaymentOrder($actor, $subtotal);
    if ($method === 'cash') {
        $test->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])->assertCreated();
    } else {
        qrisTokenFake();
        $test->actingAs($actor, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'qris'])->assertCreated();
        $payment = $order->payments()->sole();
        Http::fake(['https://api.sandbox.midtrans.com/v2/'.$payment->payment_reference.'/status' => Http::response(qrisProviderStatus($payment))]);
        $test->postJson('/api/payments/midtrans/notifications', qrisNotification($payment))->assertOk();
    }

    return $order->payments()->sole();
}

function paymentReadPaths(Payment $payment): array
{
    return ['/api/payments/history', '/api/payments/'.$payment->id.'/receipt',
        '/api/finance/summary?date_from=2026-11-10&date_to=2026-11-10', '/api/finance/transactions'];
}
