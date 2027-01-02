<?php

use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

afterEach(function () {
    Carbon::setTestNow();
});

test('application timezone is WIB Asia/Jakarta', function () {
    expect(config('app.timezone'))->toBe('Asia/Jakarta')
        ->and(date_default_timezone_get())->toBe('Asia/Jakarta');
});

test('orders store WIB wall clock time while the API keeps the UTC ISO serialization format', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-05 17:30:00', 'UTC'));
    $runner = tableHoldUser();
    [$product] = tableHoldMenu();

    $response = $this->actingAs($runner)->postJson('/api/orders', [
        'order_type' => 'takeaway', 'customer_name' => 'Budi',
        'items' => [['product_id' => $product->id, 'quantity' => 1]],
    ])->assertCreated()->assertJsonPath('data.created_at', '2026-12-05T17:30:00.000000Z');

    $raw = DB::table('orders')->where('id', $response->json('data.id'))->value('created_at');
    expect($raw)->toBe('2026-12-06 00:30:00')
        ->and(Order::findOrFail($response->json('data.id'))->order_number)->toStartWith('ORD-20261206-003000-');
});

test('midtrans config exposes the merchant and QRIS payment method mapping used by QRIS', function () {
    expect(config('services.midtrans'))->toHaveKeys(['server_key', 'merchant_id', 'payment_method_id']);
});
