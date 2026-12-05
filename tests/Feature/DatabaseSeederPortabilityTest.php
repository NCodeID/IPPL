<?php

use App\Models\Order;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\Role;
use App\Models\Table;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

require_once dirname(__DIR__).'/TableHoldFixtures.php';

uses(RefreshDatabase::class);

const SEEDED_ROLE_IDS = [1 => 'admin', 2 => 'akuntan', 3 => 'kasir', 4 => 'dapur', 5 => 'runner', 6 => 'gudang'];

/**
 * Snapshot of every table the base seeder writes, used to prove a second run changes nothing.
 *
 * @return array<string, string>
 */
function baseSeedSnapshot(): array
{
    return collect(['roles', 'users', 'permissions', 'permission_role', 'categories', 'products', 'units', 'ingredients',
        'product_recipes', 'tables', 'payment_methods', 'cash_categories'])
        ->mapWithKeys(fn (string $table): array => [$table => DB::table($table)->get()->sortBy(fn ($row) => json_encode($row))->values()->toJson()])
        ->all();
}

test('base seeding works in a local environment on any database without environment guards or sample transactions', function () {
    app()['env'] = 'local';

    $this->seed(DatabaseSeeder::class);

    expect(DB::connection()->getDatabaseName())->toBe('pos_runner_test')
        ->and(Order::count())->toBe(0)
        ->and(Payment::count())->toBe(0)
        ->and(User::count())->toBe(6);
    $this->assertDatabaseCount('cash_transactions', 0);
});

test('roles are created with fixed explicit ids even when the auto increment has moved on', function () {
    Role::create(['name' => 'temporary'])->delete();

    $this->seed(DatabaseSeeder::class);

    expect(Role::orderBy('id')->pluck('name', 'id')->all())->toBe(SEEDED_ROLE_IDS);
    foreach (SEEDED_ROLE_IDS as $id => $name) {
        expect(User::where('email', $name.'@pos.com')->sole()->role_id)->toBe($id);
    }
});

test('running the base seeder twice is idempotent', function () {
    $this->seed(DatabaseSeeder::class);
    $first = baseSeedSnapshot();

    $this->seed(DatabaseSeeder::class);

    expect(baseSeedSnapshot())->toBe($first);
});

test('an existing role with a conflicting id is never silently changed', function (int $id, string $name) {
    $existing = Role::forceCreate(['id' => $id, 'name' => $name]);
    $before = $existing->fresh()->getAttributes();

    expect(fn () => $this->seed(DatabaseSeeder::class))->toThrow(RuntimeException::class);

    expect($existing->fresh()->getAttributes())->toBe($before)
        ->and(Role::count())->toBe(1);
    $this->assertDatabaseCount('users', 0);
})->with(['id taken by another role' => [1, 'kasir'], 'role name under a different id' => [42, 'admin']]);

test('only cash and QRIS payment methods are seeded as active', function () {
    $this->seed(DatabaseSeeder::class);

    expect(PaymentMethod::orderBy('id')->get(['name', 'type', 'is_active'])->toArray())->toBe([
        ['name' => 'Rupiah', 'type' => 'cash', 'is_active' => true],
        ['name' => 'QRIS', 'type' => 'qris', 'is_active' => true],
    ]);
});

/** Moved from the removed PaymentUatFixturesTest: additive seeding keeps existing tables and payment methods. */
test('additive table and payment method seeding preserves existing capacity and methods', function () {
    $table = tableHoldTable();
    $table->update(['capacity' => 99]);
    PaymentMethod::create(['name' => 'Existing cash', 'type' => 'cash']);
    PaymentMethod::create(['name' => 'Existing transfer', 'type' => 'transfer']);

    (new ReflectionMethod(DatabaseSeeder::class, 'seedTablesAndPaymentMethods'))->invoke(new DatabaseSeeder);

    expect($table->fresh()->capacity)->toBe(99)
        ->and(Table::count())->toBe(6)
        ->and(PaymentMethod::where('type', 'cash')->count())->toBe(1)
        ->and(PaymentMethod::where('type', 'transfer')->count())->toBe(1);
});
