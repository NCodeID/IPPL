<?php

use App\Http\Controllers\Akuntan\BestSellerController;
use App\Http\Controllers\Akuntan\CashTransactionController;
use App\Http\Controllers\Akuntan\PurchaseRequestController;
use App\Http\Controllers\Akuntan\SalesReportController;
use App\Http\Controllers\Akuntan\SettlementController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\LogoutController;
use App\Http\Controllers\Auth\RegisterController;
use App\Http\Controllers\Catalog\CategoryController;
use App\Http\Controllers\Catalog\IngredientController;
use App\Http\Controllers\Catalog\ProductController;
use App\Http\Controllers\Catalog\UnitController;
use App\Http\Controllers\Orders\KitchenOrderController;
use App\Http\Controllers\Orders\MenuRecommendationController;
use App\Http\Controllers\Orders\OrderController;
use App\Http\Controllers\Rbac\PermissionController;
use App\Http\Controllers\Rbac\RoleController;
use App\Http\Controllers\Rbac\UserController;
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

Route::middleware(['auth:sanctum', 'active', 'permission:manage_roles'])->group(
    function () {
        Route::apiResource('roles', RoleController::class);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_permissions'])->group(
    function () {
        Route::apiResource('permissions', PermissionController::class);
    },
);

Route::middleware(['auth:sanctum', 'active', 'role:admin', 'permission:manage_units'])->group(
    function () {
        Route::post('/units', [UnitController::class, 'store']);
        Route::match(['put', 'patch'], '/units/{unit}', [UnitController::class, 'update'])->whereNumber('unit');
        Route::delete('/units/{unit}', [UnitController::class, 'destroy'])->whereNumber('unit');
    }
);

Route::middleware(['auth:sanctum', 'active', 'role:admin', 'permission:manage_users'])->group(
    function () {
        Route::post('/register', [RegisterController::class, 'register']);
        Route::get('/users', [UserController::class, 'index']);
        Route::get('/users/{user}', [UserController::class, 'show']);
        Route::match(['put', 'patch'], '/users/{user}', [UserController::class, 'update']);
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
    ->middleware(['auth:sanctum', 'active', 'role:kasir', 'permission:manage_orders', 'permission:manage_payments']);

Route::post('/payments/midtrans/notifications', [OrderController::class, 'notifyQris']);
Route::middleware(['auth:sanctum', 'active', 'role:kasir,admin,akuntan', 'permission:manage_orders', 'permission:manage_payments'])->group(function () {
    Route::get('/payments/history', [OrderController::class, 'paymentHistory']);
    Route::get('/payments/{payment}/receipt', [OrderController::class, 'paymentReceipt'])->whereNumber('payment');
    Route::get('/finance/summary', [OrderController::class, 'financeSummary'])->middleware(['role:admin,akuntan', 'permission:manage_cash_transactions']);
    Route::get('/finance/transactions', [OrderController::class, 'financeTransactions'])->middleware(['role:admin,akuntan', 'permission:manage_cash_transactions']);
});

Route::get('/orders/{order}/payments/{payment}', [OrderController::class, 'showPayment'])
    ->whereNumber(['order', 'payment'])
    ->middleware(['auth:sanctum', 'active', 'role:kasir', 'permission:manage_orders', 'permission:manage_payments']);
Route::post('/orders/{order}/payments/{payment}/reconcile', [OrderController::class, 'reconcileQris'])
    ->whereNumber(['order', 'payment'])
    ->middleware(['auth:sanctum', 'active', 'role:kasir', 'permission:manage_orders', 'permission:manage_payments']);

Route::get('/menu-recommendations', MenuRecommendationController::class)
    ->middleware(['auth:sanctum', 'active', 'role:runner,kasir', 'permission:manage_orders']);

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
        Route::post('/orders', [OrderController::class, 'store'])->middleware('role:runner,kasir');
        Route::post('/orders/{order}/serve', [OrderController::class, 'serve'])->middleware('role:runner,kasir');
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_purchase_requests'])->group(
    function () {
        Route::get('/purchase-requests', [PurchaseRequestController::class, 'index']);
        Route::post('/purchase-requests', [PurchaseRequestController::class, 'store'])->middleware('role:gudang');
        Route::get('/purchase-requests/{purchaseRequest}', [PurchaseRequestController::class, 'show']);
        Route::post('/purchase-requests/{purchaseRequest}/approve', [PurchaseRequestController::class, 'approve'])->middleware('role:akuntan');
        Route::post('/purchase-requests/{purchaseRequest}/reject', [PurchaseRequestController::class, 'reject'])->middleware('role:akuntan');
        Route::post('/purchase-requests/{purchaseRequest}/submit-settlement', [SettlementController::class, 'submitSettlement'])->middleware('role:gudang');

        Route::get('/settlements', [SettlementController::class, 'index']);
        Route::get('/settlements/{purchaseRequest}', [SettlementController::class, 'show']);
        Route::post('/settlements/{purchaseRequest}/complete', [SettlementController::class, 'complete'])->middleware('role:akuntan');
        Route::post('/settlements/{purchaseRequest}/revision', [SettlementController::class, 'requestRevision'])->middleware('role:akuntan');
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_categories'])->group(
    function () {
        Route::post('/categories', [CategoryController::class, 'store']);
        Route::match(['put', 'patch'], '/categories/{category}', [CategoryController::class, 'update']);
        Route::delete('/categories/{category}', [CategoryController::class, 'destroy']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_products'])->group(
    function () {
        Route::get('/products/{product}', [ProductController::class, 'show'])->whereNumber('product');
        Route::post('/products', [ProductController::class, 'store']);
        Route::match(['put', 'patch'], '/products/{product}', [ProductController::class, 'update'])->whereNumber('product');
        Route::put('/products/{product}/recipes', [ProductController::class, 'syncRecipes'])->whereNumber('product');
        Route::delete('/products/{product}', [ProductController::class, 'destroy'])->whereNumber('product');
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_ingredients'])->group(
    function () {
        Route::get('/units', [IngredientController::class, 'units']);
        Route::get('/ingredients', [IngredientController::class, 'index']);
        Route::post('/ingredients', [IngredientController::class, 'store']);
        Route::match(['put', 'patch'], '/ingredients/{ingredient}', [IngredientController::class, 'update'])->whereNumber('ingredient');
        Route::post('/ingredients/{ingredient}/adjust-stock', [IngredientController::class, 'adjustStock'])->whereNumber('ingredient');
        Route::delete('/ingredients/{ingredient}', [IngredientController::class, 'destroy'])->whereNumber('ingredient');
    },
);

Route::middleware(['auth:sanctum', 'active', 'role:akuntan', 'permission:manage_cash_transactions'])->group(
    function () {
        Route::get('/finance/categories', [CashTransactionController::class, 'categories']);
        Route::post('/finance/transactions', [CashTransactionController::class, 'store']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'permission:manage_tables'])->group(
    function () {
        Route::post('/tables', [TableController::class, 'store']);
        Route::match(['put', 'patch'], '/tables/{table}', [TableController::class, 'update'])->whereNumber('table');
        Route::delete('/tables/{table}', [TableController::class, 'destroy'])->whereNumber('table');
    },
);

Route::middleware(['auth:sanctum', 'active', 'role:admin,akuntan', 'permission:manage_payments'])->group(
    function () {
        Route::get('/sales-reports', [SalesReportController::class, 'index']);
        Route::get('/sales-reports/{order}', [SalesReportController::class, 'show']);
    },
);

Route::middleware(['auth:sanctum', 'active', 'role:admin,akuntan', 'permission:manage_orders'])->group(
    function () {
        Route::get('/best-sellers', [BestSellerController::class, 'index']);
        Route::get('/best-sellers/{product}', [BestSellerController::class, 'show']);
    },
);
