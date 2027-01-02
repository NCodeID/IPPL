<?php

namespace App\Http\Controllers\Akuntan;

use App\Http\Controllers\Controller;
use App\Models\CashCategory;
use App\Models\CashTransaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CashTransactionController extends Controller
{
    public function categories(): JsonResponse
    {
        return response()->json([
            'data' => CashCategory::query()
                ->where('is_active', true)
                ->orderBy('type')
                ->orderBy('name')
                ->get(['id', 'name', 'type', 'is_active']),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cash_category_id' => ['required', 'integer', 'exists:cash_categories,id'],
            'amount' => ['required', 'integer', 'min:1'],
            'description' => ['required', 'string', 'max:500'],
            'transacted_at' => ['nullable', 'date'],
        ]);

        $category = CashCategory::findOrFail($validated['cash_category_id']);
        if (! $category->is_active) {
            return response()->json([
                'message' => 'Kategori kas tidak aktif.',
            ], 422);
        }

        $transaction = CashTransaction::create([
            'cash_category_id' => $category->id,
            'recorded_by' => $request->user()->id,
            'amount' => (int) $validated['amount'],
            'description' => trim($validated['description']),
            'transacted_at' => $validated['transacted_at'] ?? now(),
        ]);

        $transaction->load('cashCategory');

        return response()->json([
            'message' => 'Transaksi kas berhasil dicatat.',
            'data' => [
                'id' => $transaction->id,
                'amount' => $transaction->amount,
                'description' => $transaction->description,
                'transacted_at' => $transaction->transacted_at?->toISOString(),
                'category' => [
                    'id' => $transaction->cashCategory->id,
                    'name' => $transaction->cashCategory->name,
                    'type' => $transaction->cashCategory->type,
                    'is_active' => $transaction->cashCategory->is_active,
                ],
            ],
        ], 201);
    }
}
