<?php

namespace App\Http\Controllers\Catalog;

use App\Http\Controllers\Controller;
use App\Models\Ingredient;
use App\Models\Unit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class IngredientController extends Controller
{
    public function units(): JsonResponse
    {
        return response()->json([
            'data' => Unit::query()->orderBy('name')->get(['id', 'code', 'name']),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'active_only' => ['nullable', 'boolean'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = Ingredient::query()->with('unit:id,code,name');

        if (filled($validated['search'] ?? null)) {
            $query->where('name', 'like', '%'.$validated['search'].'%');
        }

        if (! empty($validated['active_only'])) {
            $query->where('is_active', true);
        }

        $ingredients = $query->orderBy('name')->paginate((int) ($validated['per_page'] ?? 50));

        return response()->json([
            'data' => $ingredients->getCollection()->map(fn (Ingredient $ing): array => $this->transform($ing))->all(),
            'meta' => [
                'current_page' => $ingredients->currentPage(),
                'last_page' => $ingredients->lastPage(),
                'per_page' => $ingredients->perPage(),
                'total' => $ingredients->total(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'unit_id' => ['required', 'integer', 'exists:units,id'],
            'name' => ['required', 'string', 'max:255', 'unique:ingredients,name'],
            'unit_cost' => ['required', 'integer', 'min:0'],
            'stock' => ['required', 'numeric', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
        ], ['name.unique' => 'Nama bahan sudah dipakai.']);

        $ingredient = Ingredient::create([
            'unit_id' => $validated['unit_id'],
            'name' => trim($validated['name']),
            'unit_cost' => (int) $validated['unit_cost'],
            'stock' => $validated['stock'],
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json([
            'data' => $this->transform($ingredient->load('unit:id,code,name')),
        ], 201);
    }

    public function update(Request $request, Ingredient $ingredient): JsonResponse
    {
        $validated = $request->validate([
            'unit_id' => ['sometimes', 'required', 'integer', 'exists:units,id'],
            'name' => ['sometimes', 'required', 'string', 'max:255', 'unique:ingredients,name,'.$ingredient->id],
            'unit_cost' => ['sometimes', 'required', 'integer', 'min:0'],
            'stock' => ['sometimes', 'required', 'numeric', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
        ], ['name.unique' => 'Nama bahan sudah dipakai.']);

        if (array_key_exists('name', $validated)) {
            $validated['name'] = trim($validated['name']);
        }

        $ingredient->update($validated);

        return response()->json([
            'data' => $this->transform($ingredient->fresh('unit:id,code,name')),
        ]);
    }

    public function adjustStock(Request $request, Ingredient $ingredient): JsonResponse
    {
        $validated = $request->validate([
            'delta' => ['required', 'numeric', 'not_in:0'],
        ]);

        $delta = (float) $validated['delta'];

        $updated = DB::transaction(function () use ($ingredient, $delta): ?Ingredient {
            $locked = Ingredient::query()->whereKey($ingredient->id)->lockForUpdate()->firstOrFail();
            $newStock = (float) $locked->stock + $delta;
            if ($newStock < 0) {
                return null;
            }
            $locked->update(['stock' => $newStock]);

            return $locked->fresh('unit:id,code,name');
        });

        if ($updated === null) {
            return response()->json([
                'message' => 'Stok tidak boleh kurang dari 0.',
            ], 422);
        }

        return response()->json([
            'message' => 'Stok berhasil diperbarui.',
            'data' => $this->transform($updated),
        ]);
    }

    public function destroy(Ingredient $ingredient): JsonResponse
    {
        $inUse = $ingredient->productRecipes()->exists()
            || DB::table('purchase_request_items')->where('ingredient_id', $ingredient->id)->exists();

        if ($inUse) {
            $ingredient->update(['is_active' => false]);

            return response()->json([
                'message' => 'Bahan dinonaktifkan karena masih digunakan.',
                'deactivated' => true,
            ]);
        }

        $ingredient->delete();

        return response()->json([
            'message' => 'Bahan berhasil dihapus.',
            'deactivated' => false,
        ]);
    }

    private function transform(Ingredient $ing): array
    {
        return [
            'id' => $ing->id,
            'name' => $ing->name,
            'unit_id' => $ing->unit_id,
            'unit' => $ing->unit ? [
                'id' => $ing->unit->id,
                'code' => $ing->unit->code,
                'name' => $ing->unit->name,
            ] : null,
            'unit_cost' => (int) $ing->unit_cost,
            'stock' => (float) $ing->stock,
            'is_active' => (bool) $ing->is_active,
        ];
    }
}
