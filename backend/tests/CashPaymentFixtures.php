<?php

use App\Models\CashCategory;
use App\Models\Category;
use App\Models\Order;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\User;
use Illuminate\Support\Str;

require_once __DIR__.'/TableHoldFixtures.php';

function cashPaymentUser(string $role = 'kasir', bool $active = true): User
{
    PaymentMethod::firstOrCreate(['name' => 'Cash - Rupiah'], ['type' => 'cash', 'is_active' => true]);
    CashCategory::firstOrCreate(['name' => 'Penjualan'], ['type' => 'in', 'is_active' => true]);

    return tableHoldUser($role, $active);
}

function cashPaymentOrder(User $creator, int $subtotal = 160000, array $attributes = []): Order
{
    $category = Category::firstOrCreate(['name' => 'Cash menu'], ['is_active' => true]);
    $product = Product::firstOrCreate(['name' => 'Cash dish'], ['category_id' => $category->id, 'price' => 999999]);
    $tableId = $attributes['table_id'] ?? (($attributes['order_type'] ?? 'takeaway') === 'dine_in' ? tableHoldTable()->id : null);
    $order = Order::create(array_merge([
        'order_number' => 'CASH-FIXTURE-'.Str::uuid(), 'runner_id' => $creator->id,
        'customer_name' => 'Cash customer', 'order_type' => 'takeaway', 'table_id' => $tableId,
        'status' => 'served', 'subtotal' => $subtotal, 'discount' => 0, 'tax' => 0,
    ], $attributes));
    $order->items()->create(['product_id' => $product->id, 'quantity' => 1, 'unit_price' => $subtotal]);

    return $order;
}
