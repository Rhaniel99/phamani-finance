<?php

namespace App\Interfaces\Services;

use App\Models\Account;

interface IAccountStatementService
{
    /**
     * Extrato de um mês (Y-m): movimentos que mexeram no saldo (mais recentes primeiro),
     * com o saldo depois de cada um, saldos de abertura/fechamento e o que ainda está pendente.
     *
     * @return array<string, mixed>
     */
    public function statement(Account $account, string $month): array;
}
