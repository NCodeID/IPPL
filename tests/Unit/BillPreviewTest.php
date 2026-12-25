<?php

use App\Http\Controllers\Orders\OrderController;
use Tests\TestCase;

uses(TestCase::class);

// DPPL 5.4: biaya layanan 5% dari subtotal, pajak 10% dari (subtotal + layanan), dibulatkan ke rupiah terdekat.
test('tagihan dihitung dan dibulatkan sesuai rumus', function (int $subtotal, int $layanan, int $pajak, int $total) {
    $bill = (new ReflectionMethod(OrderController::class, 'previewBill'))->invoke(app(OrderController::class), $subtotal, 0);

    expect($bill['service_charge'])->toBe($layanan)
        ->and($bill['tax'])->toBe($pajak)
        ->and($bill['total'])->toBe($total);
})->with([
    'contoh SKPL' => [160000, 8000, 16800, 184800],
    'nol' => [0, 0, 0, 0],
    'layanan di bawah setengah rupiah' => [9, 0, 1, 10],
    'layanan tepat setengah rupiah' => [10, 1, 1, 12],
]);
