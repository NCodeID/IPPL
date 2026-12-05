<?php

namespace Database\Seeders;

use App\Http\Controllers\Orders\OrderController;
use App\Models\Order;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class PosUatSeeder extends Seeder
{
    protected function verifyTarget(): void
    {
        $db = DB::connection();
        if (! app()->environment('local') || app()->configurationIsCached() || config('database.default') !== 'mysql'
            || $db->getConfig('host') !== '127.0.0.1' || (int) $db->getConfig('port') !== 3306
            || $db->getDatabaseName() !== 'point_of_sales' || $db->getConfig('url') || $db->getConfig('unix_socket')) {
            throw new RuntimeException('UAT fixture requires the verified local development target.');
        }
        $identity = $db->selectOne('SELECT @@server_uuid uuid, @@hostname hostname, @@basedir basedir');
        if ($identity->uuid !== 'd78ea7f2-8e89-11f1-bc0d-f02f744bbc0f' || strtolower($identity->hostname) !== 'nayyy'
            || ! str_contains(strtolower($identity->basedir), 'laragon')) {
            throw new RuntimeException('UAT fixture server identity mismatch.');
        }
    }

    public function run(): void
    {
        $this->verifyTarget();
        $actorId = filter_var(getenv('POS_UAT_CASHIER_ID'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $productId = filter_var(getenv('POS_UAT_PRODUCT_ID'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if (! $actorId || ! $productId) {
            throw new RuntimeException('Set POS_UAT_CASHIER_ID and POS_UAT_PRODUCT_ID to existing local IDs.');
        }
        DB::transaction(function () use ($actorId, $productId): void {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->is_active && $actor->hasRole('kasir') && $actor->hasPermissionTo('manage_orders') && $actor->hasPermissionTo('manage_payments'), 403);
            $existing = Order::query()->where('order_number', 'POS-UAT-001-A')->lockForUpdate()->first();
            if ($existing !== null) {
                abort_unless($existing->runner_id === $actor->id, 409, 'Fixture belongs to another actor.');

                return;
            }
            $request = Request::create('/api/orders', 'POST', [
                'order_type' => 'takeaway', 'customer_name' => 'Local UAT fixture',
                'note' => 'POS-UAT-001-A disposable acceptance fixture',
                'items' => [['product_id' => $productId, 'quantity' => 1]],
            ]);
            $request->setUserResolver(fn (): User => $actor);
            $response = app(OrderController::class)->store($request);
            Order::query()->findOrFail($response->getData(true)['data']['id'])->update(['order_number' => 'POS-UAT-001-A']);
        });
    }
}
