<?php

/*
| Pengelolaan data: satuan (UC-09), user (UC-03), hak akses (UC-04), meja (UC-08), bahan baku (UC-10).
*/

use App\Models\CashCategory;
use App\Models\Category;
use App\Models\Ingredient;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\Table;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed();
});

function mgUser(string $role): User
{
    return User::where('email', $role.'@pos.com')->firstOrFail();
}

function mg($test, string $role = 'admin')
{
    return $test->actingAs(mgUser($role), 'sanctum');
}

test('admin menambah, mengubah, dan menghapus satuan', function () {
    $id = mg($this)->postJson('/api/units', ['code' => ' ikat ', 'name' => ' Ikat '])
        ->assertCreated()->assertJsonPath('data.code', 'ikat')->assertJsonPath('data.name', 'Ikat')->json('data.id');

    $this->putJson("/api/units/{$id}", ['code' => 'ikt', 'name' => 'Ikatan'])->assertOk()->assertJsonPath('data.code', 'ikt');
    $this->deleteJson("/api/units/{$id}")->assertOk();

    expect(Unit::find($id))->toBeNull();
});

test('kode satuan wajib dan tidak boleh dobel', function (string $code, string $pesan) {
    Unit::create(['code' => 'ikat', 'name' => 'Ikat']);

    mg($this)->postJson('/api/units', ['code' => $code, 'name' => 'Lain'])
        ->assertUnprocessable()->assertJsonValidationErrors(['code' => $pesan]);
})->with([['', 'Kode satuan wajib diisi.'], ['ikat', 'Kode satuan sudah dipakai.']]);

test('satuan yang dipakai bahan baku tidak bisa dihapus', function () {
    $unit = Unit::create(['code' => 'ikat', 'name' => 'Ikat']);
    Ingredient::create(['unit_id' => $unit->id, 'name' => 'Kangkung uji', 'unit_cost' => 1, 'stock' => 1]);

    mg($this)->deleteJson("/api/units/{$unit->id}")->assertConflict()->assertJsonPath('message', 'Satuan masih dipakai bahan baku.');

    expect($unit->fresh())->not->toBeNull();
});

test('hanya admin yang boleh mengubah satuan', function (string $role) {
    mg($this, $role)->postJson('/api/units', ['code' => 'x', 'name' => 'X'])->assertForbidden();
})->with(['gudang', 'akuntan', 'kasir']);

test('admin mengubah nama dan email user lalu mengaktifkannya kembali', function () {
    $kasir = mgUser('kasir');
    $kasir->update(['is_active' => false]);

    mg($this)->putJson("/api/users/{$kasir->id}", ['name' => 'Kasir Baru', 'email' => 'kasirbaru@pos.com', 'is_active' => true])
        ->assertOk()->assertJsonPath('data.name', 'Kasir Baru')->assertJsonPath('data.email', 'kasirbaru@pos.com');

    expect($kasir->fresh()->is_active)->toBeTrue();
});

test('email milik user lain ditolak dengan pesan bahasa Indonesia', function () {
    mg($this)->putJson('/api/users/'.mgUser('kasir')->id, ['email' => 'dapur@pos.com'])
        ->assertUnprocessable()->assertJsonValidationErrors(['email' => 'Email sudah dipakai.']);
});

test('nama hak akses inti tidak bisa diganti tetapi keterangannya bisa', function () {
    $core = Permission::where('name', 'manage_orders')->firstOrFail();

    mg($this)->putJson("/api/permissions/{$core->id}", ['name' => 'kelola_pesanan'])
        ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'Nama hak akses inti sistem tidak boleh diganti.']);
    $this->putJson("/api/permissions/{$core->id}", ['name' => 'manage_orders', 'description' => 'Kelola pesanan'])->assertOk();

    expect($core->fresh()->description)->toBe('Kelola pesanan');
});

test('hak akses buatan sendiri bisa diubah dan nama dobel ditolak', function () {
    $custom = Permission::create(['name' => 'lihat_stok']);

    mg($this)->putJson("/api/permissions/{$custom->id}", ['name' => 'lihat_gudang'])->assertOk();
    $this->putJson("/api/permissions/{$custom->id}", ['name' => 'manage_users'])
        ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'Nama hak akses sudah dipakai.']);
});

test('admin mengubah nomor meja dan nomor dobel ditolak', function () {
    [$a, $b] = Table::orderBy('number')->take(2)->get()->all();

    mg($this)->putJson("/api/tables/{$a->id}", ['number' => 90, 'capacity' => 6])->assertOk()->assertJsonPath('data.number', 90);
    $this->putJson("/api/tables/{$a->id}", ['number' => $b->number])
        ->assertUnprocessable()->assertJsonValidationErrors(['number' => 'Nomor meja sudah dipakai.']);
});

test('meja nonaktif hanya tampil untuk pengelola meja dan bisa diaktifkan lagi', function () {
    $table = Table::firstOrFail();
    mg($this)->putJson("/api/tables/{$table->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);

    $ids = fn (string $role) => collect(mg($this, $role)->getJson('/api/tables?include_inactive=1&per_page=100')->assertOk()->json('data'))->pluck('id');
    expect($ids('admin'))->toContain($table->id)->and($ids('runner'))->not->toContain($table->id);

    mg($this)->putJson("/api/tables/{$table->id}", ['is_active' => true])->assertOk()->assertJsonPath('data.is_active', true);
});

test('gudang menambah, mengubah, dan menghapus bahan baku', function () {
    $unit = Unit::create(['code' => 'ikat', 'name' => 'Ikat']);

    $id = mg($this, 'gudang')->postJson('/api/ingredients', ['unit_id' => $unit->id, 'name' => 'Bayam uji', 'unit_cost' => 2000, 'stock' => 4])
        ->assertCreated()->json('data.id');
    $this->putJson("/api/ingredients/{$id}", ['name' => 'Bayam hijau uji'])->assertOk()->assertJsonPath('data.stock', 4);
    $this->postJson('/api/ingredients', ['unit_id' => $unit->id, 'name' => 'Bayam hijau uji', 'unit_cost' => 1, 'stock' => 1])
        ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'Nama bahan sudah dipakai.']);
    $this->deleteJson("/api/ingredients/{$id}")->assertOk()->assertJsonPath('deactivated', false);
});

test('bahan nonaktif tidak bisa diajukan di purchase request', function () {
    $unit = Unit::create(['code' => 'ikat', 'name' => 'Ikat']);
    $ingredient = Ingredient::create(['unit_id' => $unit->id, 'name' => 'Sawi uji', 'unit_cost' => 1, 'stock' => 1, 'is_active' => false]);

    mg($this, 'gudang')->postJson('/api/purchase-requests', ['items' => [
        ['ingredient_id' => $ingredient->id, 'estimated_quantity' => 1, 'estimated_price' => 1000],
    ]])->assertUnprocessable()->assertJsonValidationErrors('items.0.ingredient_id');
});

test('role bawaan tidak bisa dihapus atau diganti namanya tetapi hak aksesnya bisa diatur', function (string $name) {
    $role = Role::where('name', $name)->firstOrFail();

    mg($this)->deleteJson("/api/roles/{$role->id}")->assertUnprocessable()->assertJsonPath('message', 'Role bawaan sistem tidak boleh dihapus.');
    $this->putJson("/api/roles/{$role->id}", ['name' => $name.'-baru'])
        ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'Nama role bawaan sistem tidak boleh diganti.']);
    $this->putJson("/api/roles/{$role->id}", ['name' => $name, 'permissions' => $role->permissions->pluck('id')->all()])->assertOk();

    expect($role->fresh()->name)->toBe($name);
})->with(['admin', 'akuntan', 'kasir', 'dapur', 'runner', 'gudang']);

test('role buatan sendiri tetap bisa diganti nama dan dihapus', function () {
    $id = mg($this)->postJson('/api/roles', ['name' => 'magang'])->assertCreated()->json('id');

    $this->putJson("/api/roles/{$id}", ['name' => 'pelatihan'])->assertOk();
    $this->deleteJson("/api/roles/{$id}")->assertNoContent();
    mg($this)->postJson('/api/roles', ['name' => 'kasir'])
        ->assertUnprocessable()->assertJsonValidationErrors(['name' => 'Nama role sudah dipakai.']);
});

test('pesan validasi bawaan tampil dalam bahasa Indonesia', function () {
    mg($this)->postJson('/api/categories', ['name' => ''])
        ->assertJsonValidationErrors(['name' => 'Nama wajib diisi.']);

    $this->postJson('/api/categories', ['name' => Category::create(['name' => 'Uji'])->name])
        ->assertJsonValidationErrors(['name' => 'Nama sudah dipakai.']);
});

test('semua bahan pada resep bisa dihapus', function () {
    $unit = Unit::create(['code' => 'ikat', 'name' => 'Ikat']);
    $ingredient = Ingredient::create(['unit_id' => $unit->id, 'name' => 'Sawi uji', 'unit_cost' => 1, 'stock' => 1, 'is_active' => true]);
    $product = Product::create(['category_id' => Category::create(['name' => 'Uji'])->id, 'name' => 'Menu uji', 'price' => 1000]);
    $product->recipes()->create(['ingredient_id' => $ingredient->id, 'quantity_required' => 1]);

    mg($this)->putJson("/api/products/{$product->id}/recipes", ['recipes' => []])->assertOk();

    expect($product->recipes()->count())->toBe(0);
});

test('mutasi kas menampilkan keterangan dan tanggal yang diisi', function () {
    $category = CashCategory::where('name', 'Operasional')->firstOrFail();

    mg($this, 'akuntan')->postJson('/api/finance/transactions', [
        'cash_category_id' => $category->id, 'amount' => 5000, 'description' => 'Beli gas', 'transacted_at' => '2026-12-01T10:00:00',
    ])->assertCreated();

    $this->getJson('/api/finance/transactions?date_from=2026-12-01&date_to=2026-12-01')
        ->assertOk()->assertJsonPath('data.0.description', 'Beli gas');
});

test('stok kurang karena gabungan menu menyebut bahan dan menunya', function () {
    $unit = Unit::create(['code' => 'ikat', 'name' => 'Ikat']);
    $ingredient = Ingredient::create(['unit_id' => $unit->id, 'name' => 'Sawi uji', 'unit_cost' => 1, 'stock' => 1, 'is_active' => true]);
    $category = Category::create(['name' => 'Uji']);
    $items = [];
    foreach (['Capcay uji', 'Tumis uji'] as $name) {
        $product = Product::create(['category_id' => $category->id, 'name' => $name, 'price' => 1000]);
        $product->recipes()->create(['ingredient_id' => $ingredient->id, 'quantity_required' => 1]);
        $items[] = ['product_id' => $product->id, 'quantity' => 1];
    }

    mg($this, 'kasir')->postJson('/api/orders', ['order_type' => 'takeaway', 'customer_name' => 'Uji', 'items' => $items])
        ->assertUnprocessable()
        ->assertJsonPath('errors.stock.0', 'Stok Sawi uji tidak mencukupi untuk pesanan ini (menu: Capcay uji, Tumis uji).');
});
