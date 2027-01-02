<?php

/*
| Settlement pengadaan (UC-12, UC-16, UC-17; BR-08, BR-19, BR-21, BR-22), memakai user bawaan seeder.
*/

use App\Models\CashTransaction;
use App\Models\Ingredient;
use App\Models\PurchaseRequest;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed();
});

function stUser(string $role): User
{
    return User::where('email', $role.'@pos.com')->firstOrFail();
}

/** PR dua item: bahan pertama dibeli 3 @ 12.000, bahan kedua 2 @ 7.000. */
function stPr(string $status = 'approved'): PurchaseRequest
{
    $pr = PurchaseRequest::create(['request_number' => 'PR-ST-'.uniqid(), 'user_id' => stUser('gudang')->id, 'status' => $status]);

    foreach (['Beras uji' => 10000, 'Gula uji' => 8000] as $name => $cost) {
        $ingredient = Ingredient::create([
            'unit_id' => Unit::value('id') ?? Unit::create(['code' => 'kg', 'name' => 'Kilogram'])->id,
            'name' => $name.' '.uniqid(), 'unit_cost' => $cost, 'stock' => 5, 'is_active' => true,
        ]);
        $pr->items()->create(['ingredient_id' => $ingredient->id, 'estimated_quantity' => 3, 'estimated_price' => $cost]);
    }

    return $pr->load('items.ingredient');
}

function stRealisasi(PurchaseRequest $pr, array $pasangan = [[3, 12000], [2, 7000]]): array
{
    return ['items' => $pr->items->values()->map(fn ($item, $i) => [
        'id' => $item->id, 'actual_quantity' => $pasangan[$i][0], 'actual_price' => $pasangan[$i][1],
    ])->all()];
}

function stKirim($test, PurchaseRequest $pr, ?array $payload = null)
{
    return $test->actingAs(stUser('gudang'), 'sanctum')
        ->postJson("/api/purchase-requests/{$pr->id}/submit-settlement", $payload ?? stRealisasi($pr));
}

function stAkuntan($test, PurchaseRequest $pr, string $aksi, array $payload = [])
{
    return $test->actingAs(stUser('akuntan'), 'sanctum')->postJson("/api/settlements/{$pr->id}/{$aksi}", $payload);
}

/** Meniru request lain yang mengubah status tepat setelah PR dibaca oleh route. */
function stDidahului(PurchaseRequest $pr, string $status): void
{
    $sudah = false;
    PurchaseRequest::retrieved(function (PurchaseRequest $model) use (&$sudah, $pr, $status) {
        if (! $sudah && $model->id === $pr->id) {
            $sudah = true;
            DB::table('purchase_requests')->where('id', $pr->id)->update(['status' => $status]);
        }
    });
}

test('pengesahan menambah stok, memperbarui harga satuan, dan mencatat kas keluar', function () {
    $pr = stPr();
    stKirim($this, $pr)->assertOk();
    stAkuntan($this, $pr, 'complete')->assertOk();

    [$beras, $gula] = $pr->items->map(fn ($i) => $i->ingredient->fresh())->all();
    expect((float) $beras->stock)->toBe(8.0)->and($beras->unit_cost)->toBe(12000)
        ->and((float) $gula->stock)->toBe(7.0)->and($gula->unit_cost)->toBe(7000)
        ->and((int) CashTransaction::where('purchase_request_id', $pr->id)->sole()->amount)->toBe(50000)
        ->and($pr->fresh()->status)->toBe('completed');
});

test('item yang tidak dibeli tidak mengubah stok maupun harga satuan', function () {
    $pr = stPr();
    stKirim($this, $pr, stRealisasi($pr, [[3, 12000], [0, 7000]]))->assertOk();
    stAkuntan($this, $pr, 'complete')->assertOk();

    $gula = $pr->items[1]->ingredient->fresh();
    expect((float) $gula->stock)->toBe(5.0)->and($gula->unit_cost)->toBe(8000);
});

test('pengesahan yang didahului request lain ditolak tanpa stok atau kas ganda', function () {
    $pr = stPr();
    stKirim($this, $pr)->assertOk();
    stDidahului($pr, 'completed');

    stAkuntan($this, $pr, 'complete')->assertUnprocessable();

    expect((float) $pr->items[0]->ingredient->fresh()->stock)->toBe(5.0)
        ->and(CashTransaction::where('purchase_request_id', $pr->id)->count())->toBe(0);
});

test('realisasi, pengesahan, revisi, dan keputusan PR mengunci baris sebelum memeriksa status', function (string $status, string $role, string $path) {
    $pr = stPr($status);
    $sql = [];
    DB::listen(function ($query) use (&$sql) {
        $sql[] = $query->sql;
    });

    $this->actingAs(stUser($role), 'sanctum')
        ->postJson(str_replace('{pr}', $pr->id, $path), stRealisasi($pr) + ['note' => 'uji'])->assertOk();

    expect(collect($sql)->contains(fn ($s) => str_contains($s, 'purchase_requests') && str_contains($s, 'for update')))->toBeTrue();
})->with([
    ['approved', 'gudang', '/api/purchase-requests/{pr}/submit-settlement'],
    ['pending_settlement', 'akuntan', '/api/settlements/{pr}/complete'],
    ['pending_settlement', 'akuntan', '/api/settlements/{pr}/revision'],
    ['pending', 'akuntan', '/api/purchase-requests/{pr}/approve'],
    ['pending', 'akuntan', '/api/purchase-requests/{pr}/reject'],
]);

test('gudang menginput ulang realisasi setelah diminta revisi', function () {
    $pr = stPr();
    stKirim($this, $pr)->assertOk();
    stAkuntan($this, $pr, 'revision', ['note' => 'Harga gula salah'])->assertOk();

    $this->actingAs(stUser('gudang'), 'sanctum')->getJson("/api/settlements/{$pr->id}")
        ->assertOk()->assertJsonPath('data.revision_requested', true)->assertJsonPath('data.status', 'pending_settlement');
    $this->getJson("/api/purchase-requests/{$pr->id}")->assertJsonPath('data.revision_requested', true);

    stKirim($this, $pr, stRealisasi($pr, [[3, 12000], [2, 6500]]))->assertOk();

    expect($pr->fresh()->revision_requested_at)->toBeNull()
        ->and($pr->items()->orderBy('id')->get()[1]->actual_price)->toBe(6500);
});

test('realisasi yang sedang diperiksa tidak bisa diubah tanpa permintaan revisi', function () {
    $pr = stPr();
    stKirim($this, $pr)->assertOk();

    stKirim($this, $pr, stRealisasi($pr, [[3, 99000], [2, 7000]]))->assertUnprocessable();

    expect($pr->items()->orderBy('id')->first()->actual_price)->toBe(12000);
});

test('realisasi harus berisi semua item tepat satu kali', function (array $indeks) {
    $pr = stPr();
    $payload = stRealisasi($pr);
    $payload['items'] = array_map(fn (int $i) => $payload['items'][$i], $indeks);

    stKirim($this, $pr, $payload)->assertUnprocessable();

    expect($pr->fresh()->status)->toBe('approved');
})->with([
    'item kurang' => [[0]],
    'item dobel' => [[0, 0]],
]);
