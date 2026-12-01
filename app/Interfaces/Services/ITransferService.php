<?php

namespace App\Interfaces\Services;

use App\DTOs\Transfer\StoreTransferData;
use App\Models\Transfer;
use Illuminate\Support\Collection;

interface ITransferService
{
    /** Move o dinheiro na hora: sai de uma conta, entra na outra. */
    public function create(string $userId, StoreTransferData $dto): Transfer;

    /** Desfaz: o dinheiro volta para a conta de origem. */
    public function delete(Transfer $transfer): void;

    /**
     * Transferências do mês (Y-m), opcionalmente só as que envolvem uma conta.
     *
     * @return Collection<int, Transfer>
     */
    public function forMonth(string $userId, string $month, ?string $accountId = null): Collection;
}
