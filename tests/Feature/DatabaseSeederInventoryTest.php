<?php

use App\Models\Ingredient;
use App\Models\Order;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/**
 * DatabaseSeeder assigns fixed role_id 1-6 while RefreshDatabase rollbacks do not reset MySQL AUTO_INCREMENT,
 * so the roles are pre-created with the ids the seeder expects before running the real seeder.
 */
beforeEach(function () {
    foreach (['admin', 'akuntan', 'kasir', 'dapur', 'runner', 'gudang'] as $index => $name) {
        Role::forceCreate(['id' => $index + 1, 'name' => $name]);
    }
    $this->seed(DatabaseSeeder::class);
});

test('every active seeded product with a recipe can be ordered and decrements each ingredient by its recipe amount', function () {
    $runner = User::where('email', 'runner@pos.com')->firstOrFail();
    $products = Product::query()->where('is_active', true)->where('is_available', true)->has('recipes')->with('recipes')->get();
    expect($products)->toHaveCount(6);

    foreach ($products as $product) {
        $before = Ingredient::pluck('stock', 'id')->all();

        $this->actingAs($runner, 'sanctum')->postJson('/api/orders', [
            'order_type' => 'takeaway', 'customer_name' => 'Seed '.$product->name,
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated();

        $after = Ingredient::pluck('stock', 'id')->all();
        $used = $product->recipes->mapWithKeys(fn ($recipe): array => [$recipe->ingredient_id => bcmul((string) $recipe->quantity_required, '2', 2)])->all();
        foreach ($before as $id => $stock) {
            expect($after[$id])->toBe(bcsub($stock, $used[$id] ?? '0', 2), "{$product->name} ingredient {$id}");
        }
    }
    expect(Order::count())->toBe(6);
});

test('seeded ingredients have plausible stock for at least twenty portions of every recipe using them', function () {
    foreach (Product::query()->where('is_active', true)->with('recipes.ingredient.unit')->get() as $product) {
        foreach ($product->recipes as $recipe) {
            $ingredient = $recipe->ingredient;
            expect(bccomp((string) $recipe->quantity_required, '0', 2))->toBe(1, "{$product->name} {$ingredient->name}")
                ->and(bccomp($ingredient->stock, bcmul((string) $recipe->quantity_required, '20', 2), 2))->toBeGreaterThanOrEqual(0, "{$product->name} {$ingredient->name} ({$ingredient->unit->code})")
                ->and($ingredient->unit_cost)->toBeGreaterThan(0);
        }
    }
});

test('seeded recipe quantities are stored exactly within two decimals and use matching units', function () {
    $recipes = Product::query()->with('recipes.ingredient.unit')->get()->flatMap->recipes
        ->mapWithKeys(fn ($recipe): array => [$recipe->product->name.'|'.$recipe->ingredient->name => [$recipe->quantity_required, $recipe->ingredient->unit->code]]);

    expect($recipes['Kopi Hitam|Kopi Bubuk'])->toBe(['15.00', 'gram'])
        ->and($recipes['Nasi Goreng|Bawang Merah'])->toBe(['30.00', 'gram'])
        ->and($recipes['Es Teh Manis|Gula'])->toBe(['15.00', 'gram'])
        ->and($recipes['Es Teh Manis|Teh Celup'])->toBe(['1.00', 'pcs']);
});

test('seeder provides only cash then QRIS as active payment methods', function () {
    expect(PaymentMethod::where('is_active', true)->orderBy('id')->pluck('type')->all())->toBe(['cash', 'qris'])
        ->and(PaymentMethod::whereIn('type', ['transfer', 'card'])->where('is_active', true)->count())->toBe(0);
});

test('payments with a method other than cash or QRIS are rejected on seeded data', function (string $method) {
    $kasir = User::where('email', 'kasir@pos.com')->firstOrFail();
    $product = Product::where('name', 'Nasi Uduk')->firstOrFail();
    $order = $this->actingAs(User::where('email', 'runner@pos.com')->firstOrFail(), 'sanctum')->postJson('/api/orders', [
        'order_type' => 'takeaway', 'customer_name' => 'Seed payment', 'items' => [['product_id' => $product->id, 'quantity' => 1]],
    ])->assertCreated()->json('data.id');
    Order::whereKey($order)->update(['status' => Order::STATUS_SERVED]);

    $this->actingAs($kasir, 'sanctum')->postJson('/api/orders/'.$order.'/payments', ['method' => $method, 'tendered_amount' => 100000])
        ->assertUnprocessable()->assertJsonValidationErrors(['method']);
    $this->assertDatabaseCount('payments', 0);
})->with(['transfer', 'card', 'debit', 'ewallet']);
