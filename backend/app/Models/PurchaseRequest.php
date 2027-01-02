<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['request_number', 'user_id', 'approved_by', 'status', 'note', 'approved_at', 'revision_requested_at'])]
class PurchaseRequest extends Model
{
    use HasFactory;

    /** Baca ulang dengan row lock; panggil di dalam transaction sebelum memeriksa status. */
    public function lockedFresh(): self
    {
        return self::query()->whereKey($this->id)->lockForUpdate()->firstOrFail();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function items(): HasMany
    {
        return $this->hasMany(PurchaseRequestItem::class);
    }

    protected function casts(): array
    {
        return [
            'approved_at' => 'datetime',
            'revision_requested_at' => 'datetime',
        ];
    }
}
