<?php

namespace Database\Seeders;

use App\Models\CashCategory;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Table as TableModel;
use App\Models\User;
use App\Services\MenuRecommendationService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Data latih DUMMY untuk demo saran menu. Tidak dipanggil dari DatabaseSeeder:
 *   php artisan db:seed --class=DummyOrderSeeder
 * Stok bahan tidak berkurang. Hanya boleh dijalankan di lingkungan lokal.
 */
class DummyOrderSeeder extends Seeder
{
    private const TOTAL = 1000;

    private const PREFIX = 'DUMMY-';

    /** Pola yang sengaja ditanam: [menu utama, pasangannya, peluang pasangan ikut dibeli (%)]. */
    private const PATTERNS = [
        ['Nasi Goreng', 'Es Teh Manis', 75],
        ['Ayam Bakar', 'Es Jeruk', 65],
        ['Soto Ayam', 'Nasi Putih', 80],
        ['Mie Goreng', 'Teh Hangat', 55],
        ['Pisang Goreng', 'Kopi Susu', 60],
    ];

    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('DummyOrderSeeder hanya boleh dijalankan di lingkungan lokal (APP_ENV=local).');
        }

        $products = Product::where('is_active', true)->where('is_available', true)->orderBy('id')->get();
        $cashier = User::where('is_active', true)->whereRelation('role', 'name', 'kasir')->orderBy('id')->first();
        $method = PaymentMethod::where('type', 'cash')->where('is_active', true)->orderBy('id')->first();
        $category = CashCategory::where('name', 'Penjualan')->where('type', 'in')->where('is_active', true)->first();
        if ($products->count() < 3 || $cashier === null || $method === null || $category === null) {
            throw new RuntimeException('Data dasar belum lengkap. Jalankan php artisan db:seed lebih dulu.');
        }
        $tables = TableModel::where('is_active', true)->pluck('id')->all();

        // Benih tetap supaya pola data demo bisa diulang.
        mt_srand(2026);

        DB::transaction(function () use ($products, $cashier, $method, $category, $tables): void {
            $this->deleteOldDummies();
            for ($i = 1; $i <= self::TOTAL; $i++) {
                $this->createOrder($i, $this->pickItems($products), $cashier->id, $method->id, $category->id, $tables);
            }
        });
        mt_srand();
        Cache::forget(MenuRecommendationService::CACHE_KEY);

        $this->command?->info(self::TOTAL.' pesanan dummy dibuat. Stok bahan tidak diubah.');
    }

    private function deleteOldDummies(): void
    {
        $orders = DB::table('orders')->where('order_number', 'like', self::PREFIX.'%')->select('id');
        $payments = DB::table('payments')->whereIn('order_id', $orders)->select('id');

        DB::table('cash_transactions')->whereIn('payment_id', $payments)->orWhereIn('fee_payment_id', $payments)->delete();
        DB::table('payments')->whereIn('order_id', $orders)->delete();
        // order_items ikut terhapus (cascade).
        DB::table('orders')->where('order_number', 'like', self::PREFIX.'%')->delete();
    }

    /** @return array<int, Product> */
    private function pickItems(Collection $products): array
    {
        $byName = $products->keyBy('name');
        $items = [];

        if (mt_rand(1, 100) <= 60) {
            [$anchor, $partner, $chance] = self::PATTERNS[mt_rand(0, count(self::PATTERNS) - 1)];
            if ($byName->has($anchor) && $byName->has($partner)) {
                $items[$byName[$anchor]->id] = $byName[$anchor];
                if (mt_rand(1, 100) <= $chance) {
                    $items[$byName[$partner]->id] = $byName[$partner];
                }
            }
        }

        // Menu acak: 1 sampai 3 untuk pesanan tanpa pola, kadang 1 tambahan untuk pesanan berpola.
        $extra = $items === [] ? mt_rand(1, 3) : (mt_rand(1, 100) <= 25 ? 1 : 0);
        for ($i = 0; $i < $extra; $i++) {
            $product = $products[mt_rand(0, $products->count() - 1)];
            $items[$product->id] = $product;
        }

        return array_values($items);
    }

    private function createOrder(int $number, array $products, int $cashierId, int $methodId, int $categoryId, array $tables): void
    {
        $reference = self::PREFIX.str_pad((string) $number, 4, '0', STR_PAD_LEFT);
        $paidAt = now()->subMinutes(mt_rand(1, 29 * 24 * 60));
        $createdAt = $paidAt->copy()->subMinutes(mt_rand(10, 45));

        $items = array_map(fn (Product $product): array => [
            'product_id' => $product->id, 'unit_price' => $product->price, 'quantity' => mt_rand(1, 100) <= 85 ? 1 : 2,
        ], $products);
        $subtotal = array_sum(array_map(fn (array $item): int => $item['unit_price'] * $item['quantity'], $items));
        // Sama dengan perhitungan tagihan aplikasi: layanan 5%, pajak 10% dari subtotal + layanan.
        $service = intdiv($subtotal * 5 + 50, 100);
        $tax = intdiv(($subtotal + $service) * 10 + 50, 100);
        $total = $subtotal + $service + $tax;
        $tendered = (int) ceil($total / 5000) * 5000;
        $dineIn = $tables !== [] && mt_rand(1, 100) <= 60;

        $orderId = DB::table('orders')->insertGetId([
            'order_number' => $reference, 'runner_id' => $cashierId, 'customer_name' => 'Pelanggan Dummy '.$number,
            'order_type' => $dineIn ? 'dine_in' : 'takeaway', 'table_id' => $dineIn ? $tables[mt_rand(0, count($tables) - 1)] : null,
            'status' => 'completed', 'subtotal' => $subtotal, 'service_charge' => $service, 'tax' => $tax,
            'completed_at' => $paidAt, 'created_at' => $createdAt, 'updated_at' => $paidAt,
        ]);
        DB::table('order_items')->insert(array_map(
            fn (array $item): array => $item + ['order_id' => $orderId, 'created_at' => $createdAt, 'updated_at' => $createdAt],
            $items,
        ));
        $paymentId = DB::table('payments')->insertGetId([
            'order_id' => $orderId, 'payment_method_id' => $methodId, 'cashier_id' => $cashierId, 'amount' => $total,
            'tendered_amount' => $tendered, 'change_amount' => $tendered - $total, 'status' => 'success',
            'payment_reference' => $reference, 'paid_at' => $paidAt, 'created_at' => $paidAt, 'updated_at' => $paidAt,
        ]);
        DB::table('cash_transactions')->insert([
            'cash_category_id' => $categoryId, 'payment_id' => $paymentId, 'recorded_by' => $cashierId, 'amount' => $total,
            'description' => 'Pembayaran tunai '.$reference, 'transacted_at' => $paidAt, 'created_at' => $paidAt, 'updated_at' => $paidAt,
        ]);
    }
}
