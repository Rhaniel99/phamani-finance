<?php

namespace App\Interfaces\Services;

use App\Models\Account;
use App\Models\Transaction;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Cofre: progresso da meta, "guardar todo mês", rendimento e sugestão de reserva de emergência.
 */
interface IReserveService
{
    /**
     * Progresso para a tela: guardado, meta, %, quanto falta, quanto por mês até a data
     * e o próximo "guardar todo mês".
     *
     * @return array<string, mixed>
     */
    public function summary(Account $reserve, ?CarbonInterface $today = null): array;

    /** Dia do "guardar todo mês" num mês (YYYY-MM): dia fixo ou N-ésimo dia útil. */
    public function scheduledDate(Account $reserve, string $month): ?CarbonImmutable;

    /**
     * Plano criado/alterado depois do dia deste mês: começa no mês que vem
     * (não transfere na hora por surpresa).
     */
    public function syncAutoStart(Account $reserve, ?CarbonInterface $today = null): void;

    /** Faz as transferências do "guardar todo mês" que já venceram. Devolve quantas. */
    public function runAutoSaves(?CarbonInterface $today = null): int;

    /**
     * Saldo real do cofre (ex.: caixinha que rendeu): a diferença entra como receita
     * "Rendimentos". Não aceita valor menor (para tirar dinheiro, resgate).
     */
    public function updateBalance(Account $reserve, float $newBalance): ?Transaction;

    /**
     * Reserva de emergência sugerida: 6 × a média de despesas dos últimos 3 meses.
     *
     * @return array{monthly_average: float, months: int, suggestion: float}
     */
    public function emergencySuggestion(string $userId, ?CarbonInterface $today = null): array;
}
