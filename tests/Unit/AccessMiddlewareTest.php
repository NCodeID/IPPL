<?php

use App\Http\Middleware\ActiveUserMiddleware;
use App\Http\Middleware\RoleMiddleware;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\Request;
use Tests\TestCase;

uses(TestCase::class);

function requestAs(?User $user): Request
{
    $request = Request::create('/api/uji');
    $request->setUserResolver(fn () => $user);

    return $request;
}

function userWith(string $role, bool $active = true): User
{
    return (new User)->forceFill(['is_active' => $active])->setRelation('role', new Role(['name' => $role]));
}

test('akun aktif diteruskan, akun nonaktif ditolak 403', function (bool $active, int $status) {
    $response = (new ActiveUserMiddleware)->handle(requestAs(userWith('kasir', $active)), fn () => response('ok'));

    expect($response->getStatusCode())->toBe($status);
})->with([[true, 200], [false, 403]]);

test('hanya role yang diizinkan yang diteruskan', function (?string $role, int $status) {
    $user = $role ? userWith($role) : null;

    $response = (new RoleMiddleware)->handle(requestAs($user), fn () => response('ok'), 'kasir', 'admin');

    expect($response->getStatusCode())->toBe($status);
})->with([['kasir', 200], ['admin', 200], ['dapur', 403], [null, 403]]);
