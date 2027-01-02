<?php

use App\Services\Apriori;

/** 10 transaksi: 1 = nasi goreng, 2 = es teh, 3 = kopi. */
function contohTransaksi(): array
{
    return [[1, 2], [1, 2], [1, 2], [1, 2], [1], [2], [3], [3], [3], [1, 3]];
}

function aturan(array $rules, int $dari, int $ke): ?array
{
    foreach ($rules as $rule) {
        if ($rule['antecedent'] === $dari && $rule['consequent'] === $ke) {
            return $rule;
        }
    }

    return null;
}

test('support, confidence, dan lift sesuai hitungan tangan dan berbeda per arah', function () {
    $rules = Apriori::pairRules(contohTransaksi(), 0.2, 2);

    expect($rules)->toHaveCount(2);
    // n=10, nasi=6, teh=5, keduanya=4
    expect(aturan($rules, 1, 2))->toMatchArray(['count' => 4, 'support' => 0.4]);
    expect(aturan($rules, 1, 2)['confidence'])->toEqualWithDelta(4 / 6, 0.000001);
    expect(aturan($rules, 1, 2)['lift'])->toEqualWithDelta((4 / 6) / 0.5, 0.000001);
    expect(aturan($rules, 2, 1)['confidence'])->toEqualWithDelta(0.8, 0.000001);
    expect(aturan($rules, 2, 1)['lift'])->toEqualWithDelta(0.8 / 0.6, 0.000001);
});

test('pasangan di bawah minimum support atau minimum jumlah kemunculan dipangkas', function () {
    // {1,3} hanya muncul sekali.
    expect(aturan(Apriori::pairRules(contohTransaksi(), 0.2, 2), 1, 3))->toBeNull();
    expect(aturan(Apriori::pairRules(contohTransaksi(), 0.1, 1), 1, 3))->not->toBeNull();
    expect(Apriori::pairRules(contohTransaksi(), 0.1, 5))->toBe([]);
    expect(Apriori::pairRules(contohTransaksi(), 0.5, 1))->toBe([]);
});

test('menu yang tidak saling berhubungan bernilai lift tepat 1', function () {
    $rules = Apriori::pairRules([[1, 2], [1], [2], [3]], 0.25, 1);

    expect(aturan($rules, 1, 2)['lift'])->toBe(1.0);
});

test('menu yang tertulis dua kali dalam satu transaksi dihitung sekali', function () {
    $rules = Apriori::pairRules([[1, 1, 2], [2, 1]], 0.5, 1);

    expect($rules)->toHaveCount(2)->and(aturan($rules, 1, 2))->toMatchArray(['count' => 2, 'support' => 1.0]);
});

test('tanpa transaksi tidak menghasilkan aturan', function () {
    expect(Apriori::pairRules([], 0.02, 5))->toBe([]);
});
