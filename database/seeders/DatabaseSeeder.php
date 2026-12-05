<?php

namespace Database\Seeders;

use App\Http\Controllers\Orders\OrderController;
use App\Models\CashCategory;
use App\Models\Category;
use App\Models\Ingredient;
use App\Models\Order;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\ProductRecipe;
use App\Models\Role;
use App\Models\Table as TableModel;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $uat = $this->paymentUatEnabled();
        DB::transaction(function () use ($uat): void {
            $this->seedRolesAndUsers();
            $this->call(PermissionSeeder::class);
            $this->seedCategoriesAndProducts();
            $this->seedUnitsAndIngredients();
            $this->seedProductRecipes();
            $this->seedTablesAndPaymentMethods();
            $this->seedCashCategories();
            if ($uat) {
                $this->seedPaymentUatOrders();
            }
        });
    }

    private function paymentUatEnabled(): bool
    {
        if (! app()->environment('local')) {
            return false;
        }
        $db = DB::connection();
        if (app()->configurationIsCached() || config('database.default') !== 'mysql'
            || $db->getConfig('host') !== '127.0.0.1' || (int) $db->getConfig('port') !== 3306
            || $db->getDatabaseName() !== 'point_of_sales' || $db->getConfig('url') || $db->getConfig('unix_socket')) {
            throw new RuntimeException('Local seeding requires the verified development database.');
        }
        $identity = $db->selectOne('SELECT @@server_uuid uuid, @@hostname hostname, @@basedir basedir, @@port port');
        if ($identity->uuid !== 'd78ea7f2-8e89-11f1-bc0d-f02f744bbc0f' || strtolower($identity->hostname) !== 'nayyy'
            || ! str_contains(strtolower($identity->basedir), 'laragon') || (int) $identity->port !== 3306) {
            throw new RuntimeException('Local seeding server identity mismatch.');
        }

        return true;
    }

    private function seedPaymentUatOrders(): void
    {
        DB::transaction(function (): void {
            $actor = User::where('email', 'kasir@pos.com')->lockForUpdate()->firstOrFail();
            abort_unless($actor->is_active && $actor->hasRole('kasir') && $actor->hasPermissionTo('manage_orders') && $actor->hasPermissionTo('manage_payments'), 403);
            $product = Product::where('name', 'Nasi Uduk')->firstOrFail();
            foreach (['CASH', 'QRIS'] as $kind) {
                $prefix = 'POS-UAT-003-'.$kind.'-';
                $orders = Order::where('note', 'POS-UAT-003 '.$kind)->orderBy('id')->lockForUpdate()->get();
                $available = false;
                $next = 1;
                foreach ($orders as $order) {
                    abort_unless(preg_match('/\A'.preg_quote($prefix, '/').'([0-9]+)\z/', $order->order_number, $match), 409, 'Fixture identity is inconsistent.');
                    $next = max($next, (int) $match[1] + 1);
                    $payments = $order->payments()->orderBy('id')->lockForUpdate()->get();
                    abort_if($payments->contains('status', 'pending'), 409, 'Pending fixture requires reconciliation, not replacement.');
                    if ($payments->isEmpty() && $order->status === Order::STATUS_SERVED && $order->completed_at === null
                        && $order->order_type === 'takeaway' && $order->customer_name === 'POS UAT '.$kind) {
                        abort_unless($order->items()->exists() && (int) $order->items()->sum('subtotal') === $order->subtotal, 409, 'Fixture items are inconsistent.');
                        $available = true;
                    }
                }
                if ($available) {
                    continue;
                }
                $request = Request::create('/api/orders', 'POST', [
                    'order_type' => 'takeaway', 'customer_name' => 'POS UAT '.$kind, 'note' => 'POS-UAT-003 '.$kind,
                    'items' => [['product_id' => $product->id, 'quantity' => 1]],
                ]);
                $request->setUserResolver(fn (): User => $actor);
                $response = app(OrderController::class)->store($request);
                // Local UAT bypass only: Kitchen transitions remain unimplemented.
                Order::findOrFail($response->getData(true)['data']['id'])->update([
                    'order_number' => $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT), 'status' => Order::STATUS_SERVED,
                ]);
            }
        });
    }

    private function seedRolesAndUsers(): void
    {
        $roles = ['admin', 'akuntan', 'kasir', 'dapur', 'runner', 'gudang'];
        foreach ($roles as $role) {
            Role::firstOrCreate(['name' => $role]);
        }

        $users = [
            ['name' => 'Admin', 'email' => 'admin@pos.com', 'role_id' => 1],
            ['name' => 'Kasir', 'email' => 'kasir@pos.com', 'role_id' => 3],
            ['name' => 'Runner', 'email' => 'runner@pos.com', 'role_id' => 5],
            ['name' => 'Dapur', 'email' => 'dapur@pos.com', 'role_id' => 4],
            ['name' => 'Gudang', 'email' => 'gudang@pos.com', 'role_id' => 6],
            ['name' => 'Akuntan', 'email' => 'akuntan@pos.com', 'role_id' => 2],
        ];

        foreach ($users as $user) {
            User::firstOrCreate(
                ['email' => $user['email']],
                ['name' => $user['name'], 'password' => Hash::make('password'), 'role_id' => $user['role_id'], 'is_active' => true]
            );
        }
    }

    private function seedCategoriesAndProducts(): void
    {
        $categories = [
            ['name' => 'Main Course', 'is_active' => true],
            ['name' => 'Beverage', 'is_active' => true],
        ];

        foreach ($categories as $cat) {
            Category::firstOrCreate(['name' => $cat['name']], $cat);
        }

        $mainCourse = Category::where('name', 'Main Course')->first();
        $beverage = Category::where('name', 'Beverage')->first();

        $products = [
            ['category_id' => $mainCourse->id, 'name' => 'Nasi Goreng', 'description' => 'Nasi goreng spesial', 'price' => 25000, 'is_available' => true, 'is_active' => true],
            ['category_id' => $mainCourse->id, 'name' => 'Mie Goreng', 'description' => 'Mie goreng spesial', 'price' => 22000, 'is_available' => true, 'is_active' => true],
            ['category_id' => $mainCourse->id, 'name' => 'Nasi Uduk', 'description' => 'Nasi uduk komplit', 'price' => 20000, 'is_available' => true, 'is_active' => true],
            ['category_id' => $beverage->id, 'name' => 'Es Teh Manis', 'description' => 'Es teh manis segar', 'price' => 5000, 'is_available' => true, 'is_active' => true],
            ['category_id' => $beverage->id, 'name' => 'Es Jeruk', 'description' => 'Es jeruk peras', 'price' => 7000, 'is_available' => true, 'is_active' => true],
            ['category_id' => $beverage->id, 'name' => 'Kopi Hitam', 'description' => 'Kopi hitam panas', 'price' => 8000, 'is_available' => true, 'is_active' => true],
        ];

        foreach ($products as $prod) {
            Product::firstOrCreate(['name' => $prod['name']], $prod);
        }
    }

    private function seedUnitsAndIngredients(): void
    {
        $units = [
            ['code' => 'kg', 'name' => 'Kilogram'],
            ['code' => 'gram', 'name' => 'Gram'],
            ['code' => 'butir', 'name' => 'Butir'],
            ['code' => 'liter', 'name' => 'Liter'],
            ['code' => 'pcs', 'name' => 'Piece'],
        ];

        foreach ($units as $unit) {
            Unit::firstOrCreate(['code' => $unit['code']], $unit);
        }

        $kg = Unit::where('code', 'kg')->first();
        $gram = Unit::where('code', 'gram')->first();
        $butir = Unit::where('code', 'butir')->first();
        $liter = Unit::where('code', 'liter')->first();
        $pcs = Unit::where('code', 'pcs')->first();

        $ingredients = [
            ['unit_id' => $kg->id, 'name' => 'Beras', 'unit_cost' => 12000, 'stock' => 50.00, 'is_active' => true],
            ['unit_id' => $kg->id, 'name' => 'Mie', 'unit_cost' => 18000, 'stock' => 20.00, 'is_active' => true],
            ['unit_id' => $butir->id, 'name' => 'Telur', 'unit_cost' => 2500, 'stock' => 200.00, 'is_active' => true],
            ['unit_id' => $kg->id, 'name' => 'Ayam', 'unit_cost' => 35000, 'stock' => 15.00, 'is_active' => true],
            ['unit_id' => $liter->id, 'name' => 'Minyak Goreng', 'unit_cost' => 15000, 'stock' => 10.00, 'is_active' => true],
            ['unit_id' => $gram->id, 'name' => 'Bawang Merah', 'unit_cost' => 30, 'stock' => 5000.00, 'is_active' => true],
            ['unit_id' => $gram->id, 'name' => 'Bawang Putih', 'unit_cost' => 25, 'stock' => 5000.00, 'is_active' => true],
            ['unit_id' => $gram->id, 'name' => 'Cabai', 'unit_cost' => 40, 'stock' => 3000.00, 'is_active' => true],
            ['unit_id' => $gram->id, 'name' => 'Kopi Bubuk', 'unit_cost' => 80, 'stock' => 2000.00, 'is_active' => true],
            ['unit_id' => $butir->id, 'name' => 'Jeruk', 'unit_cost' => 3000, 'stock' => 100.00, 'is_active' => true],
            ['unit_id' => $gram->id, 'name' => 'Gula', 'unit_cost' => 14, 'stock' => 10000.00, 'is_active' => true],
            ['unit_id' => $pcs->id, 'name' => 'Teh Celup', 'unit_cost' => 500, 'stock' => 200.00, 'is_active' => true],
        ];

        foreach ($ingredients as $ing) {
            Ingredient::firstOrCreate(['name' => $ing['name']], $ing);
        }
    }

    private function seedProductRecipes(): void
    {
        $nasiGoreng = Product::where('name', 'Nasi Goreng')->first();
        $mieGoreng = Product::where('name', 'Mie Goreng')->first();
        $nasiUduk = Product::where('name', 'Nasi Uduk')->first();
        $esTeh = Product::where('name', 'Es Teh Manis')->first();
        $esJeruk = Product::where('name', 'Es Jeruk')->first();
        $kopi = Product::where('name', 'Kopi Hitam')->first();

        $beras = Ingredient::where('name', 'Beras')->first();
        $mie = Ingredient::where('name', 'Mie')->first();
        $telur = Ingredient::where('name', 'Telur')->first();
        $ayam = Ingredient::where('name', 'Ayam')->first();
        $minyak = Ingredient::where('name', 'Minyak Goreng')->first();
        $bawangMerah = Ingredient::where('name', 'Bawang Merah')->first();
        $bawangPutih = Ingredient::where('name', 'Bawang Putih')->first();
        $cabai = Ingredient::where('name', 'Cabai')->first();
        $kopiBubuk = Ingredient::where('name', 'Kopi Bubuk')->first();
        $jeruk = Ingredient::where('name', 'Jeruk')->first();
        $gula = Ingredient::where('name', 'Gula')->first();
        $teh = Ingredient::where('name', 'Teh Celup')->first();

        $recipes = [
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $beras->id, 'quantity_required' => 0.20],
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $telur->id, 'quantity_required' => 2],
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $minyak->id, 'quantity_required' => 0.05],
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $bawangMerah->id, 'quantity_required' => 30],
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $bawangPutih->id, 'quantity_required' => 20],
            ['product_id' => $nasiGoreng->id, 'ingredient_id' => $cabai->id, 'quantity_required' => 10],

            ['product_id' => $mieGoreng->id, 'ingredient_id' => $mie->id, 'quantity_required' => 0.20],
            ['product_id' => $mieGoreng->id, 'ingredient_id' => $telur->id, 'quantity_required' => 1],
            ['product_id' => $mieGoreng->id, 'ingredient_id' => $minyak->id, 'quantity_required' => 0.05],
            ['product_id' => $mieGoreng->id, 'ingredient_id' => $bawangMerah->id, 'quantity_required' => 30],
            ['product_id' => $mieGoreng->id, 'ingredient_id' => $bawangPutih->id, 'quantity_required' => 20],
            ['product_id' => $mieGoreng->id, 'ingredient_id' => $cabai->id, 'quantity_required' => 10],

            ['product_id' => $nasiUduk->id, 'ingredient_id' => $beras->id, 'quantity_required' => 0.20],
            ['product_id' => $nasiUduk->id, 'ingredient_id' => $ayam->id, 'quantity_required' => 0.05],
            ['product_id' => $nasiUduk->id, 'ingredient_id' => $minyak->id, 'quantity_required' => 0.03],

            ['product_id' => $esTeh->id, 'ingredient_id' => $teh->id, 'quantity_required' => 1],
            ['product_id' => $esTeh->id, 'ingredient_id' => $gula->id, 'quantity_required' => 15],
            ['product_id' => $esTeh->id, 'ingredient_id' => $jeruk->id, 'quantity_required' => 0.25],

            ['product_id' => $esJeruk->id, 'ingredient_id' => $jeruk->id, 'quantity_required' => 0.50],
            ['product_id' => $esJeruk->id, 'ingredient_id' => $gula->id, 'quantity_required' => 20],

            ['product_id' => $kopi->id, 'ingredient_id' => $kopiBubuk->id, 'quantity_required' => 15],
            ['product_id' => $kopi->id, 'ingredient_id' => $gula->id, 'quantity_required' => 10],
        ];

        foreach ($recipes as $recipe) {
            ProductRecipe::firstOrCreate(
                ['product_id' => $recipe['product_id'], 'ingredient_id' => $recipe['ingredient_id']],
                $recipe
            );
        }
    }

    private function seedTablesAndPaymentMethods(): void
    {
        $capacities = [
            1 => 2,
            2 => 4,
            3 => 4,
            4 => 2,
            5 => 2,
            6 => 8,
        ];

        for ($i = 1; $i <= 6; $i++) {
            TableModel::firstOrCreate(
                ['number' => $i],
                ['number' => $i, 'capacity' => $capacities[$i], 'is_active' => true],
            );
        }

        $paymentMethods = [
            ['name' => 'Rupiah', 'type' => 'cash', 'is_active' => true],
            ['name' => 'QRIS', 'type' => 'qris', 'is_active' => true],
        ];

        foreach ($paymentMethods as $pm) {
            PaymentMethod::firstOrCreate(['type' => $pm['type']], $pm);
        }
    }

    private function seedCashCategories(): void
    {
        $categories = [
            ['name' => 'Penjualan', 'type' => 'in', 'is_active' => true],
            ['name' => 'Pendapatan Lain', 'type' => 'in', 'is_active' => true],
            ['name' => 'Pembelian Bahan Baku', 'type' => 'out', 'is_active' => true],
            ['name' => 'Gaji', 'type' => 'out', 'is_active' => true],
            ['name' => 'Operasional', 'type' => 'out', 'is_active' => true],
            ['name' => 'Biaya Midtrans', 'type' => 'out', 'is_active' => true],
        ];

        foreach ($categories as $cat) {
            CashCategory::firstOrCreate(['name' => $cat['name']], $cat);
        }
    }
}
