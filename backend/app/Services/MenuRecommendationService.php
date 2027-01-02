<?php

namespace App\Services;

use App\Models\Order;
use App\Models\Product;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Saran "sering dibeli bersama" dari pesanan yang sudah selesai dan lunas.
 */
class MenuRecommendationService
{
    public const MIN_TRANSACTIONS = 50;

    public const MIN_PAIR_COUNT = 5;

    public const MIN_SUPPORT = 0.02;

    public const PERIOD_DAYS = 30;

    public const CACHE_KEY = 'menu-recommendation:rules';

    /**
     * Aturan asosiasi, disimpan di cache 24 jam.
     *
     * @return array{transactions: int, rules: array<int, array<string, int|float>>}
     */
    public function rules(): array
    {
        return Cache::remember(self::CACHE_KEY, now()->addHours(24), fn (): array => $this->build());
    }

    public function recalculate(): array
    {
        Cache::forget(self::CACHE_KEY);

        return $this->rules();
    }

    /**
     * Satu menu dengan confidence tertinggi (lift > 1) yang belum ada di pesanan dan bisa dipesan.
     * Ketersediaan diperiksa saat diminta, tidak ikut disimpan di cache.
     *
     * @param  array<int, int>  $cart  id menu yang sudah ada di pesanan
     */
    public function recommend(array $cart): ?array
    {
        $candidates = array_filter($this->rules()['rules'], fn (array $rule): bool => $rule['lift'] > 1
            && in_array($rule['antecedent'], $cart, true)
            && ! in_array($rule['consequent'], $cart, true));
        if ($candidates === []) {
            return null;
        }
        usort($candidates, fn (array $a, array $b): int => [$b['confidence'], $b['lift'], $b['support'], $a['consequent']]
            <=> [$a['confidence'], $a['lift'], $a['support'], $b['consequent']]);

        $products = Product::with(['category', 'recipes.ingredient'])
            ->findMany([...array_column($candidates, 'consequent'), ...$cart])
            ->keyBy('id');

        foreach ($candidates as $rule) {
            $product = $products->get($rule['consequent']);
            $basis = $products->get($rule['antecedent']);
            if ($product === null || $basis === null || ! $product->orderability()['is_orderable']) {
                continue;
            }

            return [
                'product' => $product->catalogData(),
                'basis' => ['id' => $basis->id, 'name' => $basis->name],
                'confidence' => round($rule['confidence'], 4),
                'support' => round($rule['support'], 4),
                'lift' => round($rule['lift'], 4),
            ];
        }

        return null;
    }

    private function build(): array
    {
        $transactions = DB::table('order_items as i')
            ->join('orders as o', 'o.id', '=', 'i.order_id')
            ->where('o.status', Order::STATUS_COMPLETED)
            ->where('o.completed_at', '>=', now()->subDays(self::PERIOD_DAYS))
            ->whereExists(fn ($query) => $query->from('payments as p')->whereColumn('p.order_id', 'o.id')->where('p.status', 'success'))
            ->get(['i.order_id', 'i.product_id'])
            ->groupBy('order_id')
            ->map(fn ($items): array => $items->pluck('product_id')->map(fn ($id): int => (int) $id)->all())
            ->all();

        return [
            'transactions' => count($transactions),
            'rules' => count($transactions) < self::MIN_TRANSACTIONS
                ? []
                : Apriori::pairRules($transactions, self::MIN_SUPPORT, self::MIN_PAIR_COUNT),
        ];
    }
}
