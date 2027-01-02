<?php

/*
| Hak akses sesuai SKPL (Tabel 2.1 dan FR-001 s.d. FR-032), memakai role dan permission bawaan seeder.
*/

use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\PurchaseRequest;
use App\Models\Table;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed();
});

function akun(string $role): User
{
    return User::where('email', $role.'@pos.com')->firstOrFail();
}

/** Ganti {order}, {payment}, {pr} dengan data nyata supaya yang diuji hak akses, bukan 404. */
function alamat(string $path): string
{
    $order = Order::create([
        'order_number' => 'ORD-AKSES', 'runner_id' => akun('runner')->id, 'table_id' => Table::firstOrFail()->id,
        'customer_name' => 'Uji', 'status' => 'served',
    ]);
    $payment = Payment::create([
        'order_id' => $order->id, 'payment_method_id' => PaymentMethod::firstOrFail()->id, 'payment_reference' => 'UJI-AKSES', 'cashier_id' => akun('kasir')->id,
        'amount' => 1000, 'status' => 'pending',
    ]);
    $pr = PurchaseRequest::create(['request_number' => 'PR-AKSES', 'user_id' => akun('gudang')->id, 'status' => 'pending']);

    return str_replace(
        ['{order}', '{payment}', '{pr}', '{table}', '{product}'],
        [$order->id, $payment->id, $pr->id, Table::orderByDesc('number')->value('id'), Product::value('id')],
        $path,
    );
}

test('admin tidak boleh menjalankan aksi operasional', function (string $method, string $path) {
    $this->actingAs(akun('admin'), 'sanctum')->json($method, alamat($path))->assertForbidden();
})->with([
    'hold meja' => ['POST', '/api/tables/{table}/hold'],
    'buat pesanan' => ['POST', '/api/orders'],
    'sajikan pesanan' => ['POST', '/api/orders/{order}/serve'],
    'bayar' => ['POST', '/api/orders/{order}/payments'],
    'status QRIS' => ['GET', '/api/orders/{order}/payments/{payment}'],
    'rekonsiliasi QRIS' => ['POST', '/api/orders/{order}/payments/{payment}/reconcile'],
    'terima pesanan' => ['POST', '/api/kitchen/orders/{order}/accept'],
    'buat PR' => ['POST', '/api/purchase-requests'],
    'setujui PR' => ['POST', '/api/purchase-requests/{pr}/approve'],
    'tolak PR' => ['POST', '/api/purchase-requests/{pr}/reject'],
    'input realisasi' => ['POST', '/api/purchase-requests/{pr}/submit-settlement'],
    'sahkan settlement' => ['POST', '/api/settlements/{pr}/complete'],
    'minta revisi' => ['POST', '/api/settlements/{pr}/revision'],
    'kategori kas' => ['GET', '/api/finance/categories'],
    'catat kas' => ['POST', '/api/finance/transactions'],
]);

test('admin boleh melihat data sesuai SKPL', function (string $path) {
    $this->actingAs(akun('admin'), 'sanctum')->getJson($path)->assertOk();
})->with([
    '/api/users', '/api/roles', '/api/permissions', '/api/units', '/api/ingredients', '/api/tables',
    '/api/orders/monitor', '/api/orders/monitor?status=completed', '/api/cashier/checkout',
    '/api/purchase-requests', '/api/settlements', '/api/finance/summary?date_from=2026-12-01&date_to=2026-12-31', '/api/finance/transactions',
    '/api/sales-reports', '/api/best-sellers', '/api/payments/history',
]);

test('role lain tidak boleh memakai fungsi di luar SKPL', function (string $role, string $path) {
    $this->actingAs(akun($role), 'sanctum')->getJson(alamat($path))->assertForbidden();
})->with([
    ['kasir', '/api/finance/summary'], ['kasir', '/api/finance/transactions'],
    ['kasir', '/api/sales-reports'], ['kasir', '/api/best-sellers'],
    ['runner', '/api/best-sellers'], ['dapur', '/api/best-sellers'],
    ['dapur', '/api/ingredients'], ['dapur', '/api/products/{product}'],
]);

test('user tidak dapat dihapus', function () {
    $this->actingAs(akun('admin'), 'sanctum')->deleteJson('/api/users/'.akun('kasir')->id)->assertMethodNotAllowed();
    expect(akun('kasir'))->not->toBeNull();
});

test('akun nonaktif ditolak saat login', function () {
    akun('kasir')->update(['is_active' => false]);

    $this->withHeaders(['Origin' => 'http://localhost:5173'])
        ->postJson('/api/login', ['email' => 'kasir@pos.com', 'password' => 'password'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['email' => 'Akun tidak dapat dipakai.']);
    $this->assertGuest('web');
});

test('setiap route yang butuh login juga memeriksa akun aktif', function () {
    $tanpaPemeriksaan = collect(Route::getRoutes())
        ->filter(fn ($route) => in_array('auth:sanctum', $route->gatherMiddleware(), true))
        ->reject(fn ($route) => in_array('active', $route->gatherMiddleware(), true))
        ->map(fn ($route) => implode('|', $route->methods()).' '.$route->uri())
        ->values()->all();

    expect($tanpaPemeriksaan)->toBe([]);
});
