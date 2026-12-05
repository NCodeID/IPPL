<?php

use App\Models\Category;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\ProductRecipe;
use App\Models\Role;
use App\Models\Table;
use App\Models\Unit;
use App\Models\User;
use Database\Seeders\PermissionSeeder;

function tableHoldUser(string $roleName = 'runner', bool $active = true): User
{
    $role = Role::firstOrCreate(['name' => $roleName]);
    (new PermissionSeeder)->run();

    return User::create([
        'name' => ucfirst($roleName),
        'email' => fake()->unique()->safeEmail(),
        'password' => 'password',
        'role_id' => $role->id,
        'is_active' => $active,
    ]);
}

function tableHoldTable(int $number = 1, bool $active = true): Table
{
    return Table::create(['number' => $number, 'capacity' => 4, 'is_active' => $active]);
}

/** @return array{0: Product, 1: Ingredient} */
function tableHoldMenu(): array
{
    $category = Category::create(['name' => 'Hold menu', 'is_active' => true]);
    $product = Product::create([
        'category_id' => $category->id,
        'name' => 'Nasi',
        'price' => 25000,
        'is_available' => true,
        'is_active' => true,
    ]);
    $unit = Unit::create(['code' => 'g', 'name' => 'Gram']);
    $ingredient = Ingredient::create([
        'unit_id' => $unit->id,
        'name' => 'Beras',
        'unit_cost' => 1000,
        'stock' => '10.00',
        'is_active' => true,
    ]);
    ProductRecipe::create(['product_id' => $product->id, 'ingredient_id' => $ingredient->id, 'quantity_required' => '0.50']);

    return [$product, $ingredient];
}

/** @return array{order_type: string, customer_name: string, table_id: int, items: array<int, array{product_id: int, quantity: int}>} */
function tableHoldOrderPayload(Table $table, Product $product): array
{
    return [
        'order_type' => 'dine_in',
        'customer_name' => 'Budi',
        'table_id' => $table->id,
        'items' => [['product_id' => $product->id, 'quantity' => 1]],
    ];
}
