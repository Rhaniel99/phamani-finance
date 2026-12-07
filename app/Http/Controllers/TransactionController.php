<?php

namespace App\Http\Controllers;

use App\DTOs\Transaction\StoreTransactionData;
use App\DTOs\Transaction\UpdateTransactionData;
use App\Interfaces\Services\IAccountService;
use App\Interfaces\Services\ICategoryService;
use App\Interfaces\Services\IPaymentService;
use App\Interfaces\Services\IRecurringTransactionService;
use App\Interfaces\Services\ITransactionService;
use App\Interfaces\Services\ITransferService;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class TransactionController extends Controller
{
    public function __construct(
        protected ITransactionService $service,
        protected IAccountService $accountService,
        protected ICategoryService $categoryService,
        protected ITransferService $transfers,
        protected IRecurringTransactionService $recurring,
    ) {}

    public function index(Request $request): Response
    {
        $userId = (string) $request->user()?->getAuthIdentifier();

        $filters = $request->validate([
            'account_id' => ['nullable', 'uuid'],
            'category_id' => ['nullable', 'uuid'],
            'tag_id' => ['nullable', 'uuid'],
            'type' => ['nullable', Rule::in(['income', 'expense'])],
            'month' => ['nullable', 'date_format:Y-m'],
            'all' => ['nullable', 'boolean'],
            'search' => ['nullable', 'string', 'max:100'],
            'kind' => ['nullable', Rule::in(['split', 'installment', 'recurring', 'shared'])],
            'status' => ['nullable', Rule::in(['paid', 'pending', 'overdue'])],
            // payment (padrão) = mês em que o dinheiro sai (cartão pela fatura); purchase = pela data.
            'view' => ['nullable', Rule::in(['payment', 'purchase'])],
        ]);

        // Padrão: um mês por vez (o atual). "Todo o período" só com all=1.
        $all = (bool) ($filters['all'] ?? false);
        if ($all) {
            unset($filters['month']);
        } else {
            $filters['month'] ??= now()->format('Y-m');
        }
        unset($filters['all']);
        $filters['view'] ??= 'payment';

        // Recorrências previstas (ainda não lançadas) do mês: entram na lista e nos totais.
        $projected = null;
        $projections = function () use (&$projected, $all, $filters, $userId): array {
            if ($projected !== null) {
                return $projected;
            }

            $compatible = ! $all
                && empty($filters['tag_id']) && empty($filters['search'])
                && in_array($filters['kind'] ?? null, [null, 'recurring'], true)
                && in_array($filters['status'] ?? null, [null, 'pending'], true);

            return $projected = $compatible
                ? $this->recurring->projections($userId, $filters['month'], $filters)
                : [];
        };

        return Inertia::render('transactions/index', [
            'filters' => (object) array_filter([
                ...$filters,
                'all' => $all ? '1' : null,
                // O padrão não precisa ir na URL.
                'view' => ($filters['view'] ?? 'payment') === 'payment' ? null : $filters['view'],
            ]),
            // Um mês cabe inteiro; "todo o período" vem em páginas de 50 ("carregar mais").
            'transactions' => fn () => $this->service->paginateForUser($userId, $filters, $all ? 50 : 500),
            'summary' => fn () => $all ? null : $this->withProjections($this->service->summaryForUser($userId, $filters), $projections()),
            'projected' => fn () => $projections(),
            'accounts' => fn () => $this->accountService->listForUser($userId),
            'categories' => fn () => $this->categoryService->listForUser($userId),
            // Transferências do mês: só sem filtros de receita/despesa (não são nenhuma das duas).
            'transfers' => fn () => $all || array_filter(array_intersect_key($filters, array_flip(['category_id', 'tag_id', 'type', 'search', 'kind', 'status']))) !== []
                ? []
                : $this->transfers->forMonth($userId, $filters['month'], $filters['account_id'] ?? null),
        ]);
    }

    /**
     * Soma as recorrências previstas aos totais do mês (e informa quanto delas é previsão).
     *
     * @param  array<string, mixed>  $summary
     * @param  list<array<string, mixed>>  $projected
     * @return array<string, mixed>
     */
    private function withProjections(array $summary, array $projected): array
    {
        $income = round(array_sum(array_map(fn ($p) => $p['type'] === 'income' ? $p['amount'] : 0, $projected)), 2);
        $expense = round(array_sum(array_map(fn ($p) => $p['type'] === 'expense' ? $p['amount'] : 0, $projected)), 2);

        $summary['income'] = round($summary['income'] + $income, 2);
        $summary['expense'] = round($summary['expense'] + $expense, 2);
        $summary['balance'] = round($summary['income'] - $summary['expense'], 2);
        $summary['due'] = round($summary['due'] + $income + $expense, 2);
        $summary['due_count'] += count($projected);
        $summary['projected'] = ['count' => count($projected), 'income' => $income, 'expense' => $expense];

        return $summary;
    }

    public function store(Request $request, StoreTransactionData $data): RedirectResponse
    {
        $this->service->create((string) $request->user()?->getAuthIdentifier(), $data);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Transação criada com sucesso!']);

        return back();
    }

    public function update(Request $request, Transaction $transaction, UpdateTransactionData $data): RedirectResponse
    {
        $this->ensureOwner($request, $transaction);

        if ($redirect = $this->rejectMirror($transaction)) {
            return $redirect;
        }

        $this->service->update($transaction, $data);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Transação atualizada!']);

        return back();
    }

    /**
     * Marca como paga (ou recebida). Só quem pagou pode marcar; vale para todos da divisão.
     */
    public function pay(Request $request, Transaction $transaction, IPaymentService $payments): RedirectResponse
    {
        $this->ensureOwner($request, $transaction);

        /** @var User $user */
        $user = $request->user();
        $payments->markPaid($transaction, $user);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $transaction->type === 'income' ? 'Marcada como recebida.' : 'Marcada como paga.',
        ]);

        return back();
    }

    public function unpay(Request $request, Transaction $transaction, IPaymentService $payments): RedirectResponse
    {
        $this->ensureOwner($request, $transaction);

        /** @var User $user */
        $user = $request->user();
        $payments->markUnpaid($transaction, $user);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Voltou para pendente.']);

        return back();
    }

    public function destroy(Request $request, Transaction $transaction): RedirectResponse
    {
        $this->ensureOwner($request, $transaction);

        if ($redirect = $this->rejectMirror($transaction)) {
            return $redirect;
        }

        $isInstallment = $transaction->installment_id !== null;

        $this->service->delete($transaction);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $isInstallment ? 'Parcelamento excluído.' : 'Transação excluída.',
        ]);

        return back();
    }

    /**
     * Cópia de divisão compartilhada: só quem criou edita. Quem recebeu pode sair da divisão em Pendências.
     */
    private function rejectMirror(Transaction $transaction): ?RedirectResponse
    {
        if (! $transaction->isMirror()) {
            return null;
        }

        Inertia::flash('toast', [
            'type' => 'error',
            'message' => 'Esta divisão foi compartilhada com você: só quem criou pode alterar. Você pode sair dela em Pendências.',
        ]);

        return back();
    }

    /**
     * Responde 404 (e não 403) para não revelar que a transação de outro usuário existe.
     */
    /**
     * "Conferido" na lista da fatura (marcar/desmarcar). Não muda valor nem status.
     */
    public function reconcile(Request $request, Transaction $transaction): RedirectResponse
    {
        $this->ensureOwner($request, $transaction);

        $transaction->forceFill([
            'reconciled_at' => $transaction->reconciled_at === null ? now() : null,
        ])->saveQuietly();

        return back();
    }

    private function ensureOwner(Request $request, Transaction $transaction): void
    {
        abort_unless($transaction->user_id === (string) $request->user()?->getAuthIdentifier(), 404);
    }
}
