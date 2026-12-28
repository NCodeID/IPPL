<?php

use App\Services\MenuRecommendationService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('rekomendasi:hitung', function (MenuRecommendationService $recommendations) {
    $result = $recommendations->recalculate();
    $this->info("Rekomendasi menu dihitung ulang dari {$result['transactions']} pesanan: ".count($result['rules']).' aturan.');
    if ($result['transactions'] < MenuRecommendationService::MIN_TRANSACTIONS) {
        $this->warn('Data belum cukup (minimal '.MenuRecommendationService::MIN_TRANSACTIONS.' pesanan), saran tidak ditampilkan.');
    }
})->purpose('Hitung ulang saran menu dan simpan di cache');
