<?php

namespace App\Console\Commands;

use App\Interfaces\Services\IBalanceService;
use App\Interfaces\Services\IPaymentService;
use App\Interfaces\Services\IRecurringTransactionService;
use App\Interfaces\Services\IReserveService;
use Illuminate\Console\Command;

class ProcessDueTransactions extends Command
{
    protected $signature = 'phamani:process-due';

    protected $description = 'Lança as recorrências vencidas (com o último valor), paga as de débito automático, aplica no saldo o que já está pago e faz o "guardar todo mês" dos cofres.';

    public function handle(IRecurringTransactionService $recurring, IPaymentService $payments, IBalanceService $balance, IReserveService $reserves): int
    {
        $created = $recurring->generateAllDue();
        $autoPaid = $payments->processAutoPay();
        $applied = $balance->applyAllDue();
        $saved = $reserves->runAutoSaves();

        $this->info("Ocorrências lançadas: {$created}. Pagas por débito automático: {$autoPaid}. Verificadas no saldo: {$applied}. Guardados nos cofres: {$saved}.");

        return self::SUCCESS;
    }
}
