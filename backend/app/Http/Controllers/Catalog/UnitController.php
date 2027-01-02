<?php

namespace App\Http\Controllers\Catalog;

use App\Http\Controllers\Controller;
use App\Models\Unit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Kelola satuan (UC-09). Daftar satuan ada di IngredientController::units. */
class UnitController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $unit = Unit::create($this->validated($request));

        return response()->json(['message' => 'Satuan berhasil ditambahkan.', 'data' => $this->transform($unit)], 201);
    }

    public function update(Request $request, Unit $unit): JsonResponse
    {
        $unit->update($this->validated($request, $unit));

        return response()->json(['message' => 'Satuan berhasil diperbarui.', 'data' => $this->transform($unit)]);
    }

    public function destroy(Unit $unit): JsonResponse
    {
        if ($unit->ingredients()->exists()) {
            return response()->json(['message' => 'Satuan masih dipakai bahan baku.'], 409);
        }

        $unit->delete();

        return response()->json(['message' => 'Satuan berhasil dihapus.']);
    }

    /** @return array{code: string, name: string} */
    private function validated(Request $request, ?Unit $unit = null): array
    {
        return $request->validate([
            'code' => ['required', 'string', 'max:20', Rule::unique('units', 'code')->ignore($unit)],
            'name' => ['required', 'string', 'max:100'],
        ], [
            'code.required' => 'Kode satuan wajib diisi.',
            'code.unique' => 'Kode satuan sudah dipakai.',
            'code.max' => 'Kode satuan maksimal 20 karakter.',
            'name.required' => 'Nama satuan wajib diisi.',
            'name.max' => 'Nama satuan maksimal 100 karakter.',
        ]);
    }

    private function transform(Unit $unit): array
    {
        return ['id' => $unit->id, 'code' => $unit->code, 'name' => $unit->name];
    }
}
