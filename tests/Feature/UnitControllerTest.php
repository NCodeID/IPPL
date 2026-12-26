<?php

namespace Tests\Feature;

use App\Http\Controllers\Catalog\UnitController;
use App\Models\Ingredient;
use App\Models\Unit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use ReflectionMethod;
use Tests\TestCase;

/** Pengujian class UnitController (UC-09): tiap method dengan data valid dan data yang gagal. */
class UnitControllerTest extends TestCase
{
    use RefreshDatabase;

    private UnitController $controller;

    protected function setUp(): void
    {
        parent::setUp();
        $this->controller = new UnitController;
    }

    private function request(array $data): Request
    {
        return Request::create('/api/units', 'POST', $data);
    }

    private function privat(string $method, mixed ...$argumen): mixed
    {
        return (new ReflectionMethod(UnitController::class, $method))->invoke($this->controller, ...$argumen);
    }

    public function test_store_menyimpan_satuan_yang_valid(): void
    {
        $respons = $this->controller->store($this->request(['code' => 'lsn', 'name' => 'Lusin']));

        $this->assertSame(201, $respons->getStatusCode());
        $this->assertSame('Satuan berhasil ditambahkan.', $respons->getData()->message);
        $this->assertDatabaseHas('units', ['code' => 'lsn', 'name' => 'Lusin']);
    }

    public function test_store_menolak_kode_yang_sudah_dipakai(): void
    {
        Unit::create(['code' => 'kg', 'name' => 'Kilogram']);

        $this->expectException(ValidationException::class);
        $this->expectExceptionMessage('Kode satuan sudah dipakai.');

        $this->controller->store($this->request(['code' => 'kg', 'name' => 'Dobel']));
    }

    public function test_update_menyimpan_perubahan_yang_valid(): void
    {
        $unit = Unit::create(['code' => 'ons', 'name' => 'Ons']);

        $respons = $this->controller->update($this->request(['code' => 'ons', 'name' => 'Ons Metrik']), $unit);

        $this->assertSame(200, $respons->getStatusCode());
        $this->assertDatabaseHas('units', ['id' => $unit->id, 'name' => 'Ons Metrik']);
    }

    public function test_update_menolak_kode_milik_satuan_lain(): void
    {
        Unit::create(['code' => 'kg', 'name' => 'Kilogram']);
        $unit = Unit::create(['code' => 'ons', 'name' => 'Ons']);

        $this->expectException(ValidationException::class);
        $this->expectExceptionMessage('Kode satuan sudah dipakai.');

        $this->controller->update($this->request(['code' => 'kg', 'name' => 'Ons']), $unit);
    }

    public function test_destroy_menghapus_satuan_yang_tidak_dipakai(): void
    {
        $unit = Unit::create(['code' => 'ikt', 'name' => 'Ikat']);

        $respons = $this->controller->destroy($unit);

        $this->assertSame(200, $respons->getStatusCode());
        $this->assertDatabaseMissing('units', ['id' => $unit->id]);
    }

    public function test_destroy_menolak_satuan_yang_dipakai_bahan(): void
    {
        $unit = Unit::create(['code' => 'kg', 'name' => 'Kilogram']);
        Ingredient::create(['unit_id' => $unit->id, 'name' => 'Beras', 'stock' => 10, 'unit_cost' => 12000]);

        $respons = $this->controller->destroy($unit);

        $this->assertSame(409, $respons->getStatusCode());
        $this->assertSame('Satuan masih dipakai bahan baku.', $respons->getData()->message);
        $this->assertDatabaseHas('units', ['id' => $unit->id]);
    }

    public function test_validated_mengembalikan_data_yang_valid(): void
    {
        $hasil = $this->privat('validated', $this->request(['code' => 'lsn', 'name' => 'Lusin', 'lain' => 'x']));

        $this->assertSame(['code' => 'lsn', 'name' => 'Lusin'], $hasil);
    }

    public static function isianSalah(): array
    {
        return [
            'kode kosong' => [['code' => '', 'name' => 'Lusin'], 'code', 'Kode satuan wajib diisi.'],
            'nama kosong' => [['code' => 'lsn', 'name' => ''], 'name', 'Nama satuan wajib diisi.'],
            'kode 21 karakter' => [['code' => str_repeat('k', 21), 'name' => 'Lusin'], 'code', 'Kode satuan maksimal 20 karakter.'],
            'nama 101 karakter' => [['code' => 'lsn', 'name' => str_repeat('n', 101)], 'name', 'Nama satuan maksimal 100 karakter.'],
        ];
    }

    #[DataProvider('isianSalah')]
    public function test_validated_menolak_isian_salah(array $isian, string $kolom, string $pesan): void
    {
        try {
            $this->privat('validated', $this->request($isian));
            $this->fail('Isian salah seharusnya ditolak.');
        } catch (ValidationException $e) {
            $this->assertSame($pesan, $e->errors()[$kolom][0]);
        }
    }

    public function test_transform_hanya_memuat_id_kode_dan_nama(): void
    {
        $unit = Unit::create(['code' => 'lsn', 'name' => 'Lusin']);

        $this->assertSame(['id' => $unit->id, 'code' => 'lsn', 'name' => 'Lusin'], $this->privat('transform', $unit));
    }

    public function test_transform_menolak_objek_selain_unit(): void
    {
        $this->expectException(\TypeError::class);

        $this->privat('transform', new Ingredient);
    }
}
