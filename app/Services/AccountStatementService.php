<?php

namespace App\Services;

use App\Interfaces\Services\IAccountStatementService;
use App\Models\Account;
use App\Models\AccountBalanceAdjustment;
use App\Models\CreditCardInvoice;
use App\Models\Settlement;
use App\Models\Transaction;
use App\Models\TransactionSplit;
use App\Models\Transfer;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Extrato da conta: tudo que mexeu no saldo, com o saldo depois de cada movimento.
 *
 * Fontes (só o que já foi aplicado no saldo): transações pagas da conta, despesas com destino
 * neste cofre, transferências, faturas pagas por ela, reembolsos recebidos nela, acertos pagos
 * e recebidos e ajustes manuais de saldo. O saldo corre de trás para frente a partir do saldo
 * atual; o que sobra antes do primeiro movimento é o "saldo anterior ao histórico".
 */
class AccountStatementService implements IAccountStatementService
{
    public function statement(Account $account, string $month): array
    {
        $start = CarbonImmutable::createFromFormat('!Y-m', $month)->startOfMonth();
        $end = $start->endOfMonth();

        $movements = $this->movements($account);

        // Saldo inicial vale desde o começo: vem antes de tudo, mesmo que você tenha lançado
        // compras de dias anteriores depois de cadastrar a conta.
        $first = $movements->reject(fn (array $e) => $e['kind'] === 'initial')->min('date');
        $movements = $movements->map(fn (array $e) => $e['kind'] === 'initial'
            ? [...$e, 'kind' => 'adjustment', 'date' => $first !== null && $first < $e['date'] ? $first : $e['date'], 'at' => '0']
            : $e);

        $entries = $movements
            ->sort(fn (array $a, array $b) => [$a['date'], $a['at']] <=> [$b['date'], $b['at']])
            ->values()
            ->all();

        // Saldo depois de cada movimento, de trás para frente a partir do saldo atual.
        $running = round((float) $account->balance, 2);
        for ($i = count($entries) - 1; $i >= 0; $i--) {
            $entries[$i]['balance_after'] = $running;
            $running = round($running - $entries[$i]['amount'], 2);
        }
        $beforeHistory = $running;

        $opening = $beforeHistory;
        $inMonth = [];
        foreach ($entries as $entry) {
            if ($entry['date'] < $start->toDateString()) {
                $opening = $entry['balance_after'];
            } elseif ($entry['date'] <= $end->toDateString()) {
                unset($entry['at']);
                $inMonth[] = $entry;
            }
        }

        $closing = $inMonth === [] ? $opening : end($inMonth)['balance_after'];
        $firstDate = $entries[0]['date'] ?? null;

        return [
            'month' => $start->format('Y-m'),
            'opening_balance' => $opening,
            'closing_balance' => $closing,
            'current_balance' => round((float) $account->balance, 2),
            // Dinheiro que já estava na conta antes do primeiro registro (saldo inicial não informado).
            'before_history' => $firstDate !== null && $firstDate >= $start->toDateString() && $firstDate <= $end->toDateString()
                && abs($beforeHistory) >= 0.005 ? $beforeHistory : null,
            'income' => round(array_sum(array_map(fn ($e) => max(0, $e['amount']), $inMonth)), 2),
            'outcome' => round(array_sum(array_map(fn ($e) => min(0, $e['amount']), $inMonth)), 2),
            // Mais recentes primeiro, como no app do banco.
            'entries' => array_reverse($inMonth),
            'pending' => $this->pending($account, $start, $end),
        ];
    }

    /**
     * @return Collection<int, array{id: string, kind: string, date: string, at: string, description: string, detail: string|null, amount: float, transaction_id: string|null}>
     */
    private function movements(Account $account): Collection
    {
        $id = $account->id;
        $rows = collect();

        $entry = fn (string $kind, string $recordId, string $date, mixed $at, string $description, ?string $detail, float $amount, ?string $transactionId = null) => [
            'id' => $kind.':'.$recordId,
            'kind' => $kind,
            'date' => substr($date, 0, 10),
            'at' => (string) $at,
            'description' => $description,
            'detail' => $detail,
            'amount' => round($amount, 2),
            'transaction_id' => $transactionId,
        ];

        // Transações pagas na conta (numa divisão paga por você, sai o valor cheio).
        Transaction::query()
            ->where('account_id', $id)
            ->where('balance_applied', true)
            ->with('category:id,name')
            ->get()
            ->each(function (Transaction $t) use ($rows, $entry) {
                $sign = $t->type === 'expense' ? -1 : 1;
                $rows->push($entry(
                    $t->type === 'expense' ? 'expense' : 'income',
                    $t->id,
                    ($t->paid_at ?? $t->date)->toDateString(),
                    $t->created_at,
                    $t->name,
                    $t->category?->name,
                    $sign * $t->cashAmount(),
                    $t->id,
                ));
            });

        // Despesa com destino neste cofre (repor reserva).
        Transaction::query()
            ->where('destination_account_id', $id)
            ->where('balance_applied', true)
            ->with('account:id,name')
            ->get()
            ->each(fn (Transaction $t) => $rows->push($entry(
                'to_reserve', $t->id, ($t->paid_at ?? $t->date)->toDateString(), $t->created_at,
                $t->name, 'de '.($t->account->name ?? '—'), $t->cashAmount(), $t->id,
            )));

        Transfer::query()
            ->where(fn ($q) => $q->where('from_account_id', $id)->orWhere('to_account_id', $id))
            ->with(['fromAccount:id,name', 'toAccount:id,name'])
            ->get()
            ->each(function (Transfer $t) use ($rows, $entry, $id) {
                $out = $t->from_account_id === $id;
                $rows->push($entry(
                    $out ? 'transfer_out' : 'transfer_in',
                    $t->id,
                    $t->date->toDateString(),
                    $t->created_at,
                    $t->description ?? 'Transferência',
                    $out ? 'para '.($t->toAccount->name ?? '—') : 'de '.($t->fromAccount->name ?? '—'),
                    $out ? -(float) $t->amount : (float) $t->amount,
                ));
            });

        CreditCardInvoice::query()
            ->where('paid_from_account_id', $id)
            ->whereNotNull('paid_at')
            ->with('account:id,name')
            ->get()
            ->each(fn (CreditCardInvoice $i) => $rows->push($entry(
                'invoice', $i->id, $i->paid_at->toDateString(), $i->updated_at,
                'Fatura '.($i->account->name ?? 'do cartão'), $i->reference_month->format('m/Y'), -(float) $i->paid_amount,
            )));

        // Reembolsos recebidos direto ("Receber"). Os que vieram por acerto confirmado entram pelo acerto.
        TransactionSplit::query()
            ->where('reimbursement_account_id', $id)
            ->whereNull('settlement_id')
            ->whereNotNull('reimbursed_amount')
            ->with(['transaction:id,name', 'contact:id,name'])
            ->get()
            ->each(fn (TransactionSplit $s) => $rows->push($entry(
                'received', $s->id, (string) $s->reimbursed_at?->toDateString(), $s->updated_at,
                $s->transaction->name ?? 'Reembolso', 'recebido de '.($s->contact->name ?? 'contato'), (float) $s->reimbursed_amount,
            )));

        // Acerto pago por esta conta (sai na hora; volta se for recusado ou cancelado).
        Settlement::query()
            ->where('from_account_id', $id)
            ->whereIn('status', ['pending', 'confirmed'])
            ->get()
            ->each(fn (Settlement $s) => $rows->push($entry(
                'settlement_out', $s->id, $s->paid_on->toDateString(), $s->created_at,
                'Acerto pago', 'para '.$this->userName($s->creditor_user_id).($s->status === 'pending' ? ' · aguardando confirmação' : ''),
                -(float) $s->amount,
            )));

        Settlement::query()
            ->where('to_account_id', $id)
            ->where('status', 'confirmed')
            ->get()
            ->each(fn (Settlement $s) => $rows->push($entry(
                'settlement_in', $s->id, $s->paid_on->toDateString(), $s->confirmed_at ?? $s->updated_at,
                'Acerto recebido', 'de '.$this->userName($s->debtor_user_id), (float) $s->amount,
            )));

        AccountBalanceAdjustment::query()
            ->where('account_id', $id)
            ->get()
            ->each(fn (AccountBalanceAdjustment $a) => $rows->push($entry(
                $a->reason === 'initial' ? 'initial' : 'adjustment', $a->id, $a->created_at->toDateString(), $a->created_at,
                $a->reason === 'initial' ? 'Saldo inicial' : 'Correção de saldo',
                $a->reason === 'initial' ? null : 'de '.number_format((float) $a->old_balance, 2, ',', '.').' para '.number_format((float) $a->new_balance, 2, ',', '.'),
                (float) $a->new_balance - (float) $a->old_balance,
            )));

        return $rows;
    }

    /**
     * Transações do mês que ainda vão mexer no saldo (pendentes ou futuras).
     *
     * @return list<array<string, mixed>>
     */
    private function pending(Account $account, CarbonImmutable $start, CarbonImmutable $end): array
    {
        return Transaction::query()
            ->where(fn ($q) => $q->where('account_id', $account->id)->orWhere('destination_account_id', $account->id))
            ->where('balance_applied', false)
            ->whereNull('paid_by_contact_id')
            ->whereBetween('date', [$start->toDateString(), $end->toDateString()])
            ->orderBy('date')
            ->get()
            ->map(function (Transaction $t) use ($account) {
                $toHere = $t->destination_account_id === $account->id && $t->account_id !== $account->id;
                $sign = $toHere || $t->type === 'income' ? 1 : -1;

                return [
                    'id' => 'pending:'.$t->id,
                    'kind' => $toHere ? 'to_reserve' : ($t->type === 'expense' ? 'expense' : 'income'),
                    'date' => $t->date->toDateString(),
                    'description' => $t->name,
                    'amount' => round($sign * $t->cashAmount(), 2),
                    'transaction_id' => $t->id,
                ];
            })
            ->values()
            ->all();
    }

    private function userName(?string $userId): string
    {
        static $cache = [];

        if ($userId === null) {
            return '—';
        }

        return $cache[$userId] ??= (string) (User::query()->whereKey($userId)->value('name') ?? '—');
    }
}
