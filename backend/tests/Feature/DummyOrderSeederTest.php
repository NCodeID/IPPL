<?php

use App\Models\CashTransaction;
use App\Models\Ingredient;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DummyOrderSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;

uses(RefreshDatabase::class);

beforeEach(fn () => $this->seed(DatabaseSeeder::class));

test('seeder dasar menyediakan 18 menu dalam tiga kategori tanpa data ganda', function () {
    $this->seed(DatabaseSeeder::class);

    expect(Product::count())->toBe(18)
        ->and(Product::distinct()->count('name'))->toBe(18)
        ->and(Product::has('recipes')->count())->toBe(18)
        ->and(Product::whereRelation('category', 'name', 'Camilan')->orderBy('name')->pluck('name')->all())
        ->toBe(['Kentang Goreng', 'Pisang Goreng', 'Tahu Crispy'])
        ->and(Ingredient::distinct()->count('name'))->toBe(Ingredient::count());
});

test('seeder dummy ditolak di luar lingkungan lokal tanpa mengubah apa pun', function () {
    expect(fn () => $this->seed(DummyOrderSeeder::class))->toThrow(RuntimeException::class);
    expect(Order::count())->toBe(0);
});

test('seeder dummy membuat 1000 pesanan lunas yang konsisten tanpa mengurangi stok, dan bisa diulang', function () {
    app()['env'] = 'local';
    $kasir = User::where('email', 'kasir@pos.com')->sole();
    $asli = Order::create([
        'order_number' => 'ORD-ASLI', 'runner_id' => $kasir->id, 'customer_name' => 'Asli',
        'order_type' => 'takeaway', 'status' => 'pending', 'subtotal' => 1000,
    ]);
    $stok = Ingredient::orderBy('id')->pluck('stock', 'id')->all();
    Cache::put('menu-recommendation:rules', ['transactions' => 0, 'rules' => []], 60);

    $this->seed(DummyOrderSeeder::class);
    $this->seed(DummyOrderSeeder::class);

    $dummy = Order::where('order_number', 'like', 'DUMMY-%');
    expect((clone $dummy)->count())->toBe(1000)
        ->and((clone $dummy)->where('status', 'completed')->count())->toBe(1000)
        ->and((clone $dummy)->min('completed_at'))->toBeGreaterThan(now()->subDays(30)->toDateTimeString())
        ->and((clone $dummy)->max('completed_at'))->toBeLessThanOrEqual(now()->toDateTimeString())
        ->and(Payment::where('status', 'success')->count())->toBe(1000)
        ->and(CashTransaction::count())->toBe(1000)
        ->and(Order::count())->toBe(1001)
        ->and($asli->fresh()->status)->toBe('pending')
        ->and(Ingredient::orderBy('id')->pluck('stock', 'id')->all())->toBe($stok)
        ->and(Cache::has('menu-recommendation:rules'))->toBeFalse();

    // Riwayat pembayaran menilai data dummy konsisten, bukan CONFLICT.
    $this->actingAs($kasir, 'sanctum')->getJson('/api/payments/history?per_page=100')->assertOk()
        ->assertJsonPath('meta.total', 1000)->assertJsonMissing(['integrity' => 'CONFLICT']);

    // Pola yang ditanam terbaca oleh Apriori.
    $nasi = Product::where('name', 'Nasi Goreng')->sole();
    $this->getJson('/api/menu-recommendations?product_ids[]='.$nasi->id)->assertOk()
        ->assertJsonPath('data.product.name', 'Es Teh Manis');
});
