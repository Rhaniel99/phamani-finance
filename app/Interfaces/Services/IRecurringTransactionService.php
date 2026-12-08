<?php

namespace App\Interfaces\Services;

use App\DTOs\Transaction\StoreTransactionData;
use App\Models\RecurringTransaction;
use App\Models\Transaction;

interface IRecurringTransactionService
{
    public function createRecurringTransaction(string $userId, StoreTransactionData $dto): RecurringTransaction;

    /**
     * Lança as ocorrências que já venceram, repetindo o último valor lançado.
     * Retorna quantas ocorrências foram criadas.
     */
    public function generateDue(RecurringTransaction $recurring, bool $markPaid = false): int;

    /**
     * Roda generateDue() para todas as recorrências ativas (usado pela tarefa agendada).
     */
    public function generateAllDue(): int;

    /**
     * Encerra a recorrência a partir de hoje: nenhuma nova ocorrência é lançada.
     */
    public function end(RecurringTransaction $recurring): void;

    /**
     * Encerra uma série que ficou sem ocorrências (todas excluídas).
     */
    public function closeOrphan(RecurringTransaction $recurring): void;

    /**
     * Lança agora as ocorrências previstas até a data (inclusive), para poder editá-las antes do dia.
     * Devolve a ocorrência da data pedida (ou null se a data não é da série).
     */
    public function launchUntil(RecurringTransaction $recurring, string $date): ?Transaction;

    /**
     * Ocorrências previstas (ainda não lançadas) que caem no mês, para os meses futuros não
     * parecerem mais leves do que são. Cada uma repete o último valor lançado da recorrência.
     * No modo "por pagamento", compra no cartão cai no mês em que a fatura vence.
     *
     * @param  array{account_id?: string|null, category_id?: string|null, type?: string|null, view?: string|null}  $filters
     * @return list<array<string, mixed>>
     */
    public function projections(string $userId, string $month, array $filters = []): array;
}
