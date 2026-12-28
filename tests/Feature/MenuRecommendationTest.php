<?php

use App\Models\Ingredient;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\ProductRecipe;
use App\Models\User;
use App\Services\MenuRecommendationService;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed(DatabaseSeeder::class);
    Cache::flush();
});

function menu(string $nama): Product
{
    return Product::where('name', $nama)->sole();
}

function pengguna(string $role): User
{
    return User::where('email', $role.'@pos.com')->sole();
}

/** Pesanan selesai dan lunas berisi menu yang disebut, sebanyak $jumlah. */
function riwayat(array $namaMenu, int $jumlah, array $opsi = []): void
{
    $opsi += ['status' => 'completed', 'pembayaran' => 'success', 'hari' => 1];
    $kasir = pengguna('kasir');
    $produk = array_map(fn (string $nama): Product => menu($nama), $namaMenu);

    for ($i = 0; $i < $jumlah; $i++) {
        $waktu = now()->subDays($opsi['hari']);
        $order = Order::create([
            'order_number' => fake()->unique()->bothify('REK-##########'),
            'runner_id' => $kasir->id, 'customer_name' => 'Riwayat', 'order_type' => 'takeaway',
            'status' => $opsi['status'], 'subtotal' => 1000, 'completed_at' => $waktu,
        ]);
        foreach ($produk as $item) {
            $order->items()->create(['product_id' => $item->id, 'unit_price' => $item->price, 'quantity' => 1]);
        }
        if ($opsi['pembayaran'] !== null) {
            Payment::create([
                'order_id' => $order->id, 'payment_method_id' => PaymentMethod::where('type', 'cash')->value('id'), 'cashier_id' => $kasir->id,
                'amount' => 1000, 'status' => $opsi['pembayaran'], 'paid_at' => $waktu,
                'payment_reference' => 'REF-'.$order->order_number,
            ]);
        }
    }
}

function minta(object $test, array $namaMenu, string $role = 'kasir')
{
    $ids = array_map(fn (string $nama): int => menu($nama)->id, $namaMenu);

    return $test->actingAs(pengguna($role), 'sanctum')
        ->getJson('/api/menu-recommendations?'.http_build_query(['product_ids' => $ids]));
}

/** 80 pesanan: Nasi Goreng 40 kali, 30 di antaranya dengan Es Teh Manis (75%). */
function riwayatContoh(): void
{
    riwayat(['Nasi Goreng', 'Es Teh Manis'], 30);
    riwayat(['Nasi Goreng', 'Es Jeruk'], 10);
    riwayat(['Kopi Hitam'], 40);
}

test('saran berisi satu menu dengan confidence tertinggi beserta data menunya', function (string $role) {
    riwayatContoh();

    $response = minta($this, ['Nasi Goreng'], $role)->assertOk();

    $response->assertJsonPath('data.product.name', 'Es Teh Manis')
        ->assertJsonPath('data.product.price', 5000)
        ->assertJsonPath('data.product.is_orderable', true)
        ->assertJsonPath('data.product.category.name', 'Beverage')
        ->assertJsonPath('data.basis.name', 'Nasi Goreng')
        ->assertJsonPath('data.confidence', 0.75)
        ->assertJsonPath('data.support', 0.375)
        ->assertJsonPath('data.lift', 2);
})->with(['kasir', 'runner']);

test('menu yang sudah ada di pesanan tidak disarankan lagi', function () {
    riwayatContoh();

    minta($this, ['Nasi Goreng', 'Es Teh Manis'])->assertOk()->assertJsonPath('data.product.name', 'Es Jeruk');
    minta($this, ['Nasi Goreng', 'Es Teh Manis', 'Es Jeruk'])->assertOk()->assertExactJson(['data' => null]);
});

test('menu yang tidak bisa dipesan dilewati, diganti kandidat berikutnya', function (Closure $rusak) {
    riwayatContoh();
    minta($this, ['Nasi Goreng'])->assertJsonPath('data.product.name', 'Es Teh Manis');

    // Diubah setelah aturan masuk cache: ketersediaan harus diperiksa saat diminta.
    $rusak(menu('Es Teh Manis'));

    minta($this, ['Nasi Goreng'])->assertOk()->assertJsonPath('data.product.name', 'Es Jeruk');
})->with([
    'ditandai tidak tersedia' => [fn (Product $p) => $p->update(['is_available' => false])],
    'dinonaktifkan' => [fn (Product $p) => $p->update(['is_active' => false])],
    'stok bahan habis' => [fn (Product $p) => Ingredient::where('name', 'Teh Celup')->update(['stock' => 0])],
    'resep kosong' => [fn (Product $p) => ProductRecipe::where('product_id', $p->id)->delete()],
]);

test('tidak ada saran bila lift tidak di atas 1', function () {
    // Es Teh ada di setiap pesanan, jadi membeli Nasi Goreng tidak menaikkan peluangnya.
    riwayat(['Nasi Goreng', 'Es Teh Manis'], 30);
    riwayat(['Es Teh Manis'], 30);

    minta($this, ['Nasi Goreng'])->assertOk()->assertExactJson(['data' => null]);
});

test('tidak ada saran bila pesanan selesai kurang dari batas minimum', function () {
    riwayat(['Nasi Goreng', 'Es Teh Manis'], 30);
    riwayat(['Kopi Hitam'], MenuRecommendationService::MIN_TRANSACTIONS - 31);

    minta($this, ['Nasi Goreng'])->assertOk()->assertExactJson(['data' => null]);
});

test('hanya pesanan selesai, lunas, dan 30 hari terakhir yang dihitung', function (array $opsi) {
    riwayat(['Kopi Hitam'], 60);
    riwayat(['Nasi Goreng', 'Es Teh Manis'], 20, $opsi);

    minta($this, ['Nasi Goreng'])->assertOk()->assertExactJson(['data' => null]);
})->with([
    'belum selesai' => [['status' => 'served']],
    'belum lunas' => [['pembayaran' => 'pending']],
    'pembayaran kedaluwarsa' => [['pembayaran' => 'expired']],
    'tanpa pembayaran' => [['pembayaran' => null]],
    'lebih dari 30 hari' => [['hari' => 31]],
]);

test('hasil disimpan 24 jam dan bisa dihitung ulang dengan perintah artisan', function () {
    minta($this, ['Nasi Goreng'])->assertExactJson(['data' => null]);
    riwayatContoh();

    // Masih memakai hasil lama dari cache.
    minta($this, ['Nasi Goreng'])->assertExactJson(['data' => null]);
    $this->travel(23)->hours();
    minta($this, ['Nasi Goreng'])->assertExactJson(['data' => null]);

    $this->artisan('rekomendasi:hitung')->expectsOutputToContain('80 pesanan')->assertSuccessful();
    minta($this, ['Nasi Goreng'])->assertJsonPath('data.product.name', 'Es Teh Manis');

    Cache::flush();
    riwayat(['Nasi Goreng', 'Es Jeruk'], 60);
    minta($this, ['Nasi Goreng'])->assertJsonPath('data.product.name', 'Es Jeruk');
    $this->travel(25)->hours();
    riwayat(['Nasi Goreng', 'Es Teh Manis'], 200);
    minta($this, ['Nasi Goreng'])->assertJsonPath('data.product.name', 'Es Teh Manis');
});

test('tamu ditolak 401', function () {
    $this->getJson('/api/menu-recommendations?product_ids[]=1')->assertUnauthorized();
});

test('selain kasir dan runner ditolak 403', function (string $role) {
    minta($this, ['Nasi Goreng'], $role)->assertForbidden();
})->with(['admin', 'akuntan', 'dapur', 'gudang']);

test('akun nonaktif ditolak', function () {
    pengguna('kasir')->update(['is_active' => false]);

    minta($this, ['Nasi Goreng'])->assertForbidden();
});

test('isian menu yang tidak valid ditolak', function (string $query) {
    $this->actingAs(pengguna('kasir'), 'sanctum')->getJson('/api/menu-recommendations'.$query)->assertUnprocessable();
})->with(['', '?product_ids=1', '?product_ids[]=abc', '?product_ids[]=1&product_ids[]=1', '?product_ids[]=0']);
