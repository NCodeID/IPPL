<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Penanda UC-17: Gudang hanya boleh input ulang realisasi selama revisi diminta.
        Schema::table('purchase_requests', function (Blueprint $table) {
            $table->timestamp('revision_requested_at')->nullable()->after('approved_at');
        });
    }

    public function down(): void
    {
        Schema::table('purchase_requests', function (Blueprint $table) {
            $table->dropColumn('revision_requested_at');
        });
    }
};
