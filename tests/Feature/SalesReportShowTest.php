<?php

use Illuminate\Foundation\Testing\RefreshDatabase;

require_once dirname(__DIR__).'/CashPaymentFixtures.php';

uses(RefreshDatabase::class);

test('sales report receipt uses subtotal minus discount plus service charge as PB1 tax base', function () {
    $cashier = cashPaymentUser();
    $order = cashPaymentOrder($cashier);
    $this->actingAs($cashier, 'sanctum')->postJson('/api/orders/'.$order->id.'/payments', ['method' => 'cash', 'tendered_amount' => 200000])
        ->assertCreated();

    $this->actingAs(cashPaymentUser('akuntan'), 'sanctum')->getJson('/api/sales-reports/'.$order->id)->assertOk()->assertJsonPath('data.bill', [
        'subtotal' => 160000, 'discount' => 0, 'service_charge' => 8000, 'tax_base' => 168000,
        'tax' => 16800, 'tax_rate' => 10, 'total' => 184800,
    ]);
});
