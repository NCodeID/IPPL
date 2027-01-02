<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['category_id', 'name', 'description', 'price', 'image_url', 'is_available', 'is_active'])]
class Product extends Model
{
    use HasFactory;

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function recipes(): HasMany
    {
        return $this->hasMany(ProductRecipe::class);
    }

    /**
     * Bisa dipesan atau tidak (satu porsi). Butuh relasi category dan recipes.ingredient.
     *
     * @return array{is_orderable: bool, unavailable_reason: ?string}
     */
    public function orderability(): array
    {
        $reason = $this->unavailableReason();

        return ['is_orderable' => $reason === null, 'unavailable_reason' => $reason];
    }

    /** Bentuk menu yang dipakai daftar menu dan saran menu. */
    public function catalogData(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'price' => $this->price,
            'image_url' => $this->image_url,
            'category' => [
                'id' => $this->category?->id,
                'name' => $this->category?->name,
            ],
            'is_available' => $this->is_available,
            ...$this->orderability(),
        ];
    }

    private function unavailableReason(): ?string
    {
        if (! $this->is_active) {
            return 'product_inactive';
        }
        if (! $this->category || ! $this->category->is_active) {
            return 'category_inactive';
        }
        if (! $this->is_available) {
            return 'not_available';
        }
        if ($this->recipes->isEmpty()) {
            return 'recipe_missing';
        }
        foreach ($this->recipes as $recipe) {
            if (! $recipe->ingredient || bccomp((string) $recipe->quantity_required, '0', 2) <= 0) {
                return 'recipe_invalid';
            }
        }
        foreach ($this->recipes as $recipe) {
            if (! $recipe->ingredient->is_active) {
                return 'ingredient_inactive';
            }
        }
        foreach ($this->recipes as $recipe) {
            if (bccomp((string) $recipe->quantity_required, (string) $recipe->ingredient->stock, 2) > 0) {
                return 'insufficient_stock';
            }
        }

        return null;
    }

    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'is_available' => 'boolean',
            'is_active' => 'boolean',
        ];
    }
}
