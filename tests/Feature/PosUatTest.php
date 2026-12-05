<?php

use App\Models\Order;
use Database\Seeders\PosUatSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

test('UAT seeder rejects testing environment before writing', function () {
    expect(fn () => (new PosUatSeeder)->run())->toThrow(RuntimeException::class);
    $this->assertDatabaseCount('orders', 0);
});

test('UAT fixture uses existing order stock rules once and never creates provider history', function () {
    $actor = tableHoldUser('kasir');
    [$product, $ingredient] = tableHoldMenu();
    putenv('POS_UAT_CASHIER_ID='.$actor->id);
    putenv('POS_UAT_PRODUCT_ID='.$product->id);
    try {
        $seeder = new class extends PosUatSeeder
        {
            protected function verifyTarget(): void {}
        };
        $seeder->run();
        $seeder->run();
        expect(Order::sole()->order_number)->toBe('POS-UAT-001-A');
        expect(Order::sole()->status)->toBe('pending');
        expect((float) $ingredient->fresh()->stock)->toBe(9.5);
        $this->assertDatabaseCount('order_items', 1);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('cash_transactions', 0);
    } finally {
        putenv('POS_UAT_CASHIER_ID');
        putenv('POS_UAT_PRODUCT_ID');
    }
});
