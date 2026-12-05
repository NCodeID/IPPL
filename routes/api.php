<?php

use App\Http\Controllers\Akuntan\BestSellerController;
use App\Http\Controllers\Akuntan\PurchaseRequestController;
use App\Http\Controllers\Akuntan\SalesReportController;
use App\Http\Controllers\Akuntan\SettlementController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\LogoutController;
use App\Http\Controllers\Auth\RegisterController;
use App\Http\Controllers\Catalog\CategoryController;
use App\Http\Controllers\Catalog\ProductController;
use App\Http\Controllers\Orders\KitchenOrderController;
use App\Http\Controllers\Orders\OrderController;
use App\Http\Controllers\Rbac\PermissionController;
use App\Http\Controllers\Rbac\RoleController;
use App\Http\Controllers\Tables\TableController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::post('/login', [LoginController::class, 'login']);

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::get('/user', function (Request $request) {
        return $request->user()->load('role.permissions');
    });

    Route::post('/logout', [LogoutController::class, 'logout']);
});

Route::middleware(['auth:sanctum', 'permission:manage_roles'])->group(
    function () {
        Route::apiResource('roles', RoleController::class);
    },
);

Route::middleware(['auth:sanctum', 'permission:manage_permissions'])->group(
    function () {
        Route::apiResource('permissions', PermissionController::class);
    },
);

Route::middleware(['auth:sanctum', 'active', 'role:admin', 'permission:manage_users'])->group(
    function () {
        Route::post('/register', [RegisterController::class, 'register']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:view_tables'])->group(
    function () {
        Route::get('/tables/summary', [TableController::class, 'summary']);
        Route::get('/tables', [TableController::class, 'index']);
        Route::get('/tables/{table}', [TableController::class, 'show']);
    },
);

Route::match(['post', 'patch', 'delete'], '/tables/{table}/hold', [TableController::class, 'hold'])
    ->middleware(['auth:sanctum', 'active', 'permission:view_tables', 'permission:manage_orders', 'role:runner,kasir']);

Route::get('/cashier/checkout', [OrderController::class, 'checkout'])
    ->middleware(['auth:sanctum', 'active', 'role:kasir,admin', 'permission:manage_orders', 'permission:manage_payments']);

Route::post('/orders/{order}/payments', [OrderController::class, 'pay'])
    ->whereNumber('order')
    ->middleware(['auth:sanctum', 'active', 'role:kasir,admin', 'permission:manage_orders', 'permission:manage_payments']);

Route::post('/payments/midtrans/notifications', [OrderController::class, 'notifyQris']);
Route::middleware(['auth:sanctum', 'active', 'role:kasir,admin,akuntan', 'permission:manage_orders', 'permission:manage_payments'])->group(function () {
    Route::get('/payments/history', [OrderController::class, 'paymentHistory']);
    Route::get('/payments/{payment}/receipt', [OrderController::class, 'paymentReceipt'])->whereNumber('payment');
    Route::get('/finance/summary', [OrderController::class, 'financeSummary'])->middleware('permission:manage_cash_transactions');
    Route::get('/finance/transactions', [OrderController::class, 'financeTransactions'])->middleware('permission:manage_cash_transactions');
});

Route::get('/orders/{order}/payments/{payment}', [OrderController::class, 'showPayment'])
    ->whereNumber(['order', 'payment'])
    ->middleware(['auth:sanctum', 'active', 'role:kasir,admin', 'permission:manage_orders', 'permission:manage_payments']);
Route::post('/orders/{order}/payments/{payment}/reconcile', [OrderController::class, 'reconcileQris'])
    ->whereNumber(['order', 'payment'])
    ->middleware(['auth:sanctum', 'active', 'role:kasir,admin', 'permission:manage_orders', 'permission:manage_payments']);

Route::prefix('kitchen/orders')->middleware(['auth:sanctum', 'active', 'role:dapur', 'permission:manage_orders'])->group(function () {
    Route::get('/', [KitchenOrderController::class, 'index']);
    Route::post('/{order}/accept', [KitchenOrderController::class, 'accept'])->whereNumber('order');
    Route::post('/{order}/ready', [KitchenOrderController::class, 'ready'])->whereNumber('order');
});

Route::middleware(['auth:sanctum', 'active', 'permission:manage_orders'])->group(
    function () {
        Route::get('/categories', [CategoryController::class, 'index']);
        Route::get('/products', [ProductController::class, 'index']);
        Route::get('/orders/monitor', [OrderController::class, 'monitor']);
        Route::get('/orders/{order}', [OrderController::class, 'show']);
        Route::post('/orders', [OrderController::class, 'store'])->middleware('role:runner,kasir,admin');
        Route::post('/orders/{order}/serve', [OrderController::class, 'serve'])->middleware('role:runner,kasir');
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_purchase_requests'])->group(
    function () {
        Route::get('/purchase-requests', [PurchaseRequestController::class, 'index']);
        Route::get('/purchase-requests/{purchaseRequest}', [PurchaseRequestController::class, 'show']);
        Route::post('/purchase-requests/{purchaseRequest}/approve', [PurchaseRequestController::class, 'approve']);
        Route::post('/purchase-requests/{purchaseRequest}/reject', [PurchaseRequestController::class, 'reject']);

        Route::get('/settlements', [SettlementController::class, 'index']);
        Route::get('/settlements/{purchaseRequest}', [SettlementController::class, 'show']);
        Route::post('/settlements/{purchaseRequest}/complete', [SettlementController::class, 'complete']);
        Route::post('/settlements/{purchaseRequest}/revision', [SettlementController::class, 'requestRevision']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_payments'])->group(
    function () {
        Route::get('/sales-reports', [SalesReportController::class, 'index']);
        Route::get('/sales-reports/{order}', [SalesReportController::class, 'show']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_orders'])->group(
    function () {
        Route::get('/best-sellers', [BestSellerController::class, 'index']);
        Route::get('/best-sellers/{product}', [BestSellerController::class, 'show']);
    },
);
