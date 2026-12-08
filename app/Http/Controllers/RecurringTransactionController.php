<?php

namespace App\Http\Controllers;

use App\Interfaces\Services\IRecurringTransactionService;
use App\Models\RecurringTransaction;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class RecurringTransactionController extends Controller
{
    public function __construct(
        protected IRecurringTransactionService $service,
    ) {}

    /**
     * Encerra a recorrência: as ocorrências já lançadas ficam, nenhuma nova é criada.
     */
    public function end(Request $request, RecurringTransaction $recurring): RedirectResponse
    {
        // 404 (e não 403) para não revelar que a recorrência de outro usuário existe.
        abort_unless($recurring->user_id === (string) $request->user()?->getAuthIdentifier(), 404);

        $this->service->end($recurring);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Recorrência encerrada.']);

        return back();
    }

    /**
     * Lança agora a ocorrência prevista de uma data (e as anteriores ainda não lançadas),
     * para editar o valor antes do dia. Entra pendente.
     */
    public function launch(Request $request, RecurringTransaction $recurring): RedirectResponse
    {
        abort_unless($recurring->user_id === (string) $request->user()?->getAuthIdentifier(), 404);

        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d']]);

        $launched = $this->service->launchUntil($recurring, $data['date']);

        if ($launched === null || $launched->date->toDateString() !== $data['date']) {
            Inertia::flash('toast', ['type' => 'error', 'message' => 'Essa data não é uma ocorrência prevista da recorrência.']);

            return back();
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Ocorrência lançada. Agora você pode editar.']);

        return back();
    }
}
