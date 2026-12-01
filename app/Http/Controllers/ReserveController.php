<?php

namespace App\Http\Controllers;

use App\Interfaces\Services\IReserveService;
use App\Models\Account;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/**
 * Cofre: atualizar o saldo (rendimento) e sugestão de reserva de emergência.
 * Guardar e resgatar são transferências (TransferController).
 */
class ReserveController extends Controller
{
    public function __construct(
        protected IReserveService $reserves,
    ) {}

    public function updateBalance(Request $request, Account $account): RedirectResponse
    {
        abort_unless($account->user_id === (string) $request->user()?->getAuthIdentifier() && $account->isReserve(), 404);

        $data = $request->validate(['balance' => ['required', 'numeric', 'min:0']]);

        $created = $this->reserves->updateBalance($account, (float) $data['balance']);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $created !== null ? 'Rendimento lançado.' : 'O saldo já estava certo.',
        ]);

        return back();
    }

    public function emergency(Request $request): JsonResponse
    {
        return response()->json(
            $this->reserves->emergencySuggestion((string) $request->user()?->getAuthIdentifier()),
        );
    }
}
