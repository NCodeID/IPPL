<?php

namespace App\Services;

/**
 * Association rule mining dengan algoritma Apriori, sampai itemset berisi 2 item.
 */
class Apriori
{
    /**
     * @param  array<int|string, array<int, int>>  $transactions  daftar id item per transaksi
     * @return array<int, array{antecedent: int, consequent: int, count: int, support: float, confidence: float, lift: float}>
     */
    public static function pairRules(array $transactions, float $minSupport, int $minCount): array
    {
        $total = count($transactions);
        if ($total === 0) {
            return [];
        }
        $minimum = max($minCount, (int) ceil($minSupport * $total - 1e-9));
        $transactions = array_map(fn (array $items): array => array_values(array_unique($items)), $transactions);

        // L1: item yang cukup sering muncul.
        $itemCounts = [];
        foreach ($transactions as $items) {
            foreach ($items as $item) {
                $itemCounts[$item] = ($itemCounts[$item] ?? 0) + 1;
            }
        }
        $frequent = array_filter($itemCounts, fn (int $count): bool => $count >= $minimum);

        // L2: pasangan hanya dibentuk dari item L1 (prinsip Apriori).
        $pairCounts = [];
        foreach ($transactions as $items) {
            $items = array_values(array_filter($items, fn (int $item): bool => isset($frequent[$item])));
            sort($items);
            for ($i = 0, $n = count($items); $i < $n; $i++) {
                for ($j = $i + 1; $j < $n; $j++) {
                    $pairCounts[$items[$i]][$items[$j]] = ($pairCounts[$items[$i]][$items[$j]] ?? 0) + 1;
                }
            }
        }

        $rules = [];
        foreach ($pairCounts as $first => $partners) {
            foreach ($partners as $second => $count) {
                if ($count < $minimum) {
                    continue;
                }
                foreach ([[$first, $second], [$second, $first]] as [$antecedent, $consequent]) {
                    $rules[] = [
                        'antecedent' => $antecedent,
                        'consequent' => $consequent,
                        'count' => $count,
                        'support' => (float) ($count / $total),
                        'confidence' => (float) ($count / $frequent[$antecedent]),
                        // Sama dengan confidence / support(consequent), tetapi tepat 1 bila saling bebas.
                        'lift' => (float) (($count * $total) / ($frequent[$antecedent] * $frequent[$consequent])),
                    ];
                }
            }
        }

        return $rules;
    }
}
