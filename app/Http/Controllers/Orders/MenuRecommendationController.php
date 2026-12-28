<?php

namespace App\Http\Controllers\Orders;

use App\Http\Controllers\Controller;
use App\Services\MenuRecommendationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class MenuRecommendationController extends Controller
{
    #[OA\Get(
        path: '/api/menu-recommendations',
        summary: 'Saran menu yang sering dibeli bersama (Apriori)',
        security: [['sanctum' => []]],
        tags: ['Orders'],
        parameters: [
            new OA\Parameter(name: 'product_ids[]', in: 'query', required: true, schema: new OA\Schema(type: 'array', items: new OA\Items(type: 'integer'))),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Satu saran, atau data null bila tidak ada'),
            new OA\Response(response: 401, description: 'Belum login'),
            new OA\Response(response: 403, description: 'Bukan kasir atau runner'),
            new OA\Response(response: 422, description: 'Daftar menu tidak valid'),
        ],
    )]
    public function __invoke(Request $request, MenuRecommendationService $recommendations): JsonResponse
    {
        $validated = $request->validate([
            'product_ids' => ['required', 'array', 'max:50'],
            'product_ids.*' => ['integer', 'min:1', 'distinct'],
        ]);

        return response()->json(['data' => $recommendations->recommend(array_map('intval', $validated['product_ids']))]);
    }
}
