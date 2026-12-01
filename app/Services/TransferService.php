<?php

namespace App\Services;

use App\DTOs\Transfer\StoreTransferData;
use App\Interfaces\Repositories\IAccountRepository;
use App\Interfaces\Services\ITransferService;
use App\Models\Transfer;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class TransferService implements ITransferService
{
    public function __construct(
        protected IAccountRepository $accounts,
    ) {}

    public function create(string $userId, StoreTransferData $dto): Transfer
    {
        return DB::transaction(function () use ($userId, $dto) {
            /** @var Transfer $transfer */
            $transfer = Transfer::query()->create([
                'user_id' => $userId,
                'from_account_id' => $dto->from_account_id,
                'to_account_id' => $dto->to_account_id,
                'amount' => round($dto->amount, 2),
                'date' => $dto->date,
                'description' => $dto->description !== null && trim($dto->description) !== '' ? trim($dto->description) : null,
            ]);

            $amount = (float) $transfer->amount;
            $this->accounts->applyTransaction($transfer->from_account_id, $amount, 'expense');
            $this->accounts->applyTransaction($transfer->to_account_id, $amount, 'income');

            return $transfer;
        });
    }

    public function delete(Transfer $transfer): void
    {
        DB::transaction(function () use ($transfer) {
            $amount = (float) $transfer->amount;
            $this->accounts->revertTransaction($transfer->from_account_id, $amount, 'expense');
            $this->accounts->revertTransaction($transfer->to_account_id, $amount, 'income');

            $transfer->delete();
        });
    }

    public function forMonth(string $userId, string $month, ?string $accountId = null): Collection
    {
        $start = CarbonImmutable::parse($month.'-01');

        return Transfer::query()
            ->where('user_id', $userId)
            ->whereBetween('date', [$start->toDateString(), $start->endOfMonth()->toDateString()])
            ->when($accountId !== null, fn ($q) => $q->where(
                fn ($q) => $q->where('from_account_id', $accountId)->orWhere('to_account_id', $accountId),
            ))
            ->with(['fromAccount:id,name,type', 'toAccount:id,name,type'])
            ->orderByDesc('date')
            ->orderByDesc('created_at')
            ->get();
    }
}
