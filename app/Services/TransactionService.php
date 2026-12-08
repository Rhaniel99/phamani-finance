<?php

namespace App\Services;

use App\DTOs\Transaction\StoreTransactionData;
use App\DTOs\Transaction\UpdateTransactionData;
use App\Interfaces\Repositories\ITransactionRepository;
use App\Interfaces\Services\IBalanceService;
use App\Interfaces\Services\IInstallmentService;
use App\Interfaces\Services\IRecurringTransactionService;
use App\Interfaces\Services\IReimbursementService;
use App\Interfaces\Services\IShareService;
use App\Interfaces\Services\ISplitService;
use App\Interfaces\Services\ITagService;
use App\Interfaces\Services\ITransactionService;
use App\Models\Account;
use App\Models\Installment;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class TransactionService implements ITransactionService
{
    public function __construct(
        protected ITransactionRepository $repository,
        protected IBalanceService $balance,
        protected IInstallmentService $installmentService,
        protected IRecurringTransactionService $recurringService,
        protected ISplitService $splits,
        protected IShareService $shares,
        protected IReimbursementService $reimbursements,
        protected ITagService $tags,
    ) {}

    public function create(string $userId, StoreTransactionData $dto): Model
    {
        $this->splits->validate($dto->split, $dto->amount, $dto->type);

        return DB::transaction(function () use ($userId, $dto) {
            $created = $this->createRecord($userId, $dto);

            // Tags: na transação, em todas as parcelas ou na primeira ocorrência (as próximas copiam).
            if ($dto->tags !== []) {
                $this->tags->syncFor(match (true) {
                    $created instanceof Installment => Transaction::query()->where('installment_id', $created->id)->get(),
                    $created instanceof RecurringTransaction => Transaction::query()->where('recurring_id', $created->id)->get(),
                    default => [$created],
                }, $userId, $dto->tags);
            }

            return $created;
        });
    }

    private function createRecord(string $userId, StoreTransactionData $dto): Model
    {
        if ($dto->is_installment) {
            return $this->installmentService->createInstallment($userId, $dto);
        }

        if ($dto->is_recurring) {
            return $this->recurringService->createRecurringTransaction($userId, $dto);
        }

        return DB::transaction(function () use ($userId, $dto) {
            $parts = $this->splits->compute($dto->amount, $dto->split);

            $accountId = $parts['paid_by_contact_id'] === null ? $dto->account_id : null;

            /** @var Transaction $transaction */
            $transaction = $this->repository->create([
                'user_id' => $userId,
                // Se outra pessoa pagou, nenhuma conta sua é afetada.
                'account_id' => $accountId,
                'destination_account_id' => Transaction::destinationFor($dto->type, $accountId, $dto->destination_account_id),
                'category_id' => $dto->category_id,
                'name' => $dto->description,
                'description' => $dto->description,
                'type' => $dto->type,
                'amount' => $parts['amount'],
                'total_amount' => $parts['total_amount'],
                'paid_by_contact_id' => $parts['paid_by_contact_id'],
                'date' => $dto->date,
            ]);

            $this->splits->sync($transaction, $parts['shares'], $parts['tracked']);

            // Data futura: fica "agendada" e só entra no saldo quando a data chegar.
            $this->balance->applyIfDue($transaction);

            return $transaction;
        });
    }

    public function update(Transaction $transaction, UpdateTransactionData $dto): Transaction
    {
        $this->splits->validate($dto->split, $dto->amount, $dto->type);

        return DB::transaction(function () use ($transaction, $dto) {
            // Tira o efeito antigo (se havia) e reaplica com os dados novos, se a data já chegou.
            // Cobre troca de valor, de tipo, de conta e de data.
            $this->balance->revert($transaction);

            // Parcelas mantêm o sufixo "(n/total)" no nome.
            $name = $dto->description;
            if ($transaction->installment_id !== null && $transaction->installment !== null) {
                $name = "{$dto->description} ({$transaction->installment_number}/{$transaction->installment->installments})";
            }

            $parts = $this->splits->compute($dto->amount, $dto->split);
            $accountId = $parts['paid_by_contact_id'] === null ? $dto->account_id : null;

            $this->repository->update($transaction->id, [
                'account_id' => $accountId,
                'destination_account_id' => Transaction::destinationFor($dto->type, $accountId, $dto->destination_account_id),
                'category_id' => $dto->category_id,
                'name' => $name,
                'description' => $dto->description,
                'type' => $dto->type,
                'amount' => $parts['amount'],
                'total_amount' => $parts['total_amount'],
                'paid_by_contact_id' => $parts['paid_by_contact_id'],
                'date' => $dto->date,
                'paid_at' => $this->paidAtAfterEdit($transaction, $dto->date, $accountId),
            ]);

            $transaction->refresh();
            $this->splits->sync($transaction, $parts['shares'], $parts['tracked']);
            $this->balance->applyIfDue($transaction);

            $following = [];
            if ($dto->apply_to_following && $transaction->installment_id !== null) {
                $this->installmentService->updateFollowingParcels($transaction, $dto->amount, $dto->split);

                $following = Transaction::query()
                    ->where('installment_id', $transaction->installment_id)
                    ->where('installment_number', '>', $transaction->installment_number)
                    ->get()
                    ->all();
            }

            if ($dto->tags !== null) {
                $this->tags->syncFor([$transaction, ...$following], $transaction->user_id, $dto->tags);
            }

            return $transaction;
        });
    }

    /**
     * Ao mudar a data, o status volta à regra de criação:
     * data futura → pendente (não mexe no saldo); hoje/passada → paga na nova data; cartão → sempre paga.
     * Sem mudança de data, o status fica como está.
     */
    private function paidAtAfterEdit(Transaction $transaction, string $newDate, ?string $accountId): ?string
    {
        $newDate = Carbon::parse($newDate)->toDateString();
        $current = $transaction->paid_at?->toDateString();

        if ($transaction->date->toDateString() === $newDate) {
            return $current;
        }

        $isCard = $accountId !== null && Account::query()->whereKey($accountId)->value('type') === 'credit';

        return $isCard || $newDate <= now()->toDateString() ? $newDate : null;
    }

    public function delete(Transaction $transaction): void
    {
        if ($transaction->installment_id !== null && $transaction->installment !== null) {
            $this->installmentService->deleteInstallment($transaction->installment);

            return;
        }

        DB::transaction(function () use ($transaction) {
            // Quem aceitou a divisão perde a cópia.
            $this->shares->removeFor($transaction);
            $this->balance->revert($transaction);
            // Reembolsos já recebidos saem da conta junto com a compra.
            $this->reimbursements->revertFor($transaction);
            $this->repository->delete($transaction->id);

            // Última ocorrência de uma recorrência excluída: a série acaba junto. Sem isso ela
            // continuaria "viva", aparecendo como prevista e lançando de novo no próximo mês.
            if ($transaction->recurring_id !== null
                && ! Transaction::query()->where('recurring_id', $transaction->recurring_id)->exists()) {
                $recurring = RecurringTransaction::query()->find($transaction->recurring_id);
                if ($recurring !== null) {
                    $this->recurringService->closeOrphan($recurring);
                }
            }
        });
    }

    public function getRecentForDashboard(string $userId, int $limit = 5): Collection
    {
        return $this->repository->getLatestForUser($userId, $limit);
    }

    public function paginateForUser(string $userId, array $filters = [], int $perPage = 20): LengthAwarePaginator
    {
        return $this->repository->paginateForUser($userId, $filters, $perPage);
    }

    public function summaryForUser(string $userId, array $filters): array
    {
        return $this->repository->summaryForUser($userId, $filters);
    }
}
