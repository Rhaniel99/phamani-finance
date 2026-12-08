<?php

namespace App\Services;

use App\DTOs\Transaction\StoreTransactionData;
use App\Interfaces\Repositories\IRecurringTransactionRepository;
use App\Interfaces\Repositories\ITransactionRepository;
use App\Interfaces\Services\IBalanceService;
use App\Interfaces\Services\ICreditCardService;
use App\Interfaces\Services\IRecurringTransactionService;
use App\Interfaces\Services\ISplitService;
use App\Interfaces\Services\ITagService;
use App\Models\Account;
use App\Models\RecurringTransaction;
use App\Models\Share;
use App\Models\ShareLink;
use App\Models\Transaction;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class RecurringTransactionService implements IRecurringTransactionService
{
    public function __construct(
        protected IRecurringTransactionRepository $recurrings,
        protected ITransactionRepository $transactions,
        protected IBalanceService $balance,
        protected ISplitService $splits,
        protected ITagService $tags,
        protected ICreditCardService $cards,
    ) {}

    public function createRecurringTransaction(string $userId, StoreTransactionData $dto): RecurringTransaction
    {
        return DB::transaction(function () use ($userId, $dto) {
            $frequency = $dto->frequency;
            $date = CarbonImmutable::parse($dto->date);
            $parts = $this->splits->compute($dto->amount, $dto->split);
            $accountId = $parts['paid_by_contact_id'] === null ? $dto->account_id : null;

            /** @var RecurringTransaction $recurring */
            $recurring = $this->recurrings->create([
                'user_id' => $userId,
                'account_id' => $accountId,
                'category_id' => $dto->category_id,
                'name' => $dto->description,
                'amount' => $parts['amount'],
                'type' => $dto->type,
                'frequency' => $frequency,
                'auto_pay' => $dto->auto_pay,
                'anchor_date' => $date->toDateString(),
                'next_run' => $frequency->nth($date, 1)->toDateString(),
            ]);

            // Primeira ocorrência
            /** @var Transaction $first */
            $first = $this->transactions->create([
                'user_id' => $userId,
                'account_id' => $accountId,
                'category_id' => $dto->category_id,
                'recurring_id' => $recurring->id,
                'name' => $dto->description,
                'description' => $dto->description,
                'type' => $dto->type,
                'amount' => $parts['amount'],
                'total_amount' => $parts['total_amount'],
                'paid_by_contact_id' => $parts['paid_by_contact_id'],
                'date' => $date->toDateString(),
            ]);

            $this->splits->sync($first, $parts['shares'], $parts['tracked']);

            $this->balance->applyIfDue($first);

            // Se a 1ª data ficou no passado, já gera as ocorrências que faltam até hoje
            // (como é histórico que você está lançando agora, entram como pagas).
            $this->generateDue($recurring, markPaid: true);

            return $recurring;
        });
    }

    public function generateDue(RecurringTransaction $recurring, bool $markPaid = false): int
    {
        $today = now()->toDateString();
        $created = 0;

        // Série sem nenhuma ocorrência (todas excluídas): encerra em vez de lançar de novo.
        if ($this->shouldRun($recurring, $today)
            && ! Transaction::query()->where('recurring_id', $recurring->id)->exists()) {
            $this->closeOrphan($recurring);

            return 0;
        }

        while ($this->shouldRun($recurring, $today)) {
            $this->launchNext($recurring, $markPaid);
            $created++;
        }

        return $created;
    }

    public function launchUntil(RecurringTransaction $recurring, string $date): ?Transaction
    {
        // Só datas que a série realmente tem (a mesma conta da previsão).
        $anchor = ($recurring->anchor_date ?? $recurring->next_run)->toImmutable();
        $probe = $recurring->next_run->toImmutable();
        for ($guard = 0; $guard < 400 && $probe->toDateString() < $date; $guard++) {
            $probe = $recurring->frequency->nextFromAnchor($anchor, $probe)->toImmutable();
        }
        if ($probe->toDateString() !== $date
            || ($recurring->end_date !== null && $date > $recurring->end_date->toDateString())) {
            return null;
        }

        $launched = null;

        // Lança na ordem até a data pedida (as anteriores ainda não lançadas vêm junto).
        for ($guard = 0; $guard < 400; $guard++) {
            $next = $recurring->next_run->toDateString();

            if ($next > $date || ($recurring->end_date !== null && $next > $recurring->end_date->toDateString())) {
                break;
            }

            // Antecipada: entra pendente; o débito automático paga no dia, como sempre.
            $launched = $this->launchNext($recurring, markPaid: false, early: $next > now()->toDateString());
        }

        return $launched;
    }

    /**
     * Cria a ocorrência de next_run e avança a série.
     */
    private function launchNext(RecurringTransaction $recurring, bool $markPaid, bool $early = false): Transaction
    {
        return DB::transaction(function () use ($recurring, $markPaid, $early) {
            $runDate = $recurring->next_run->toImmutable();

            // "Último valor": conta, categoria, nome, valor, divisão e quem pagou seguem a ocorrência
            // mais recente, então uma correção feita num mês vira a base do mês seguinte.
            $last = Transaction::query()
                ->where('recurring_id', $recurring->id)
                ->orderByDesc('date')
                ->orderByDesc('created_at')
                ->first();

            $amount = $last !== null ? (float) $last->amount : (float) $recurring->amount;

            /** @var Transaction $occurrence */
            $occurrence = $this->transactions->create([
                'user_id' => $recurring->user_id,
                'account_id' => $last !== null ? $last->account_id : $recurring->account_id,
                'category_id' => $last->category_id ?? $recurring->category_id,
                'recurring_id' => $recurring->id,
                'name' => $last->name ?? $recurring->name,
                'description' => $last->description ?? $recurring->name,
                'type' => $last->type ?? $recurring->type,
                'amount' => $amount,
                'total_amount' => $last?->total_amount,
                'paid_by_contact_id' => $last?->paid_by_contact_id,
                'date' => $runDate->toDateString(),
                // Lançada no vencimento: pendente até alguém pagar (ou paga, com débito automático).
                'paid_at' => ! $early && ($markPaid || $recurring->auto_pay) ? $runDate->toDateString() : null,
            ]);

            if ($last !== null) {
                $this->splits->copy($last, $occurrence);
                $this->tags->copy($last, $occurrence);
            }

            $this->balance->applyIfDue($occurrence);

            $anchor = ($recurring->anchor_date ?? $runDate)->toImmutable();

            $recurring->forceFill([
                'amount' => $amount,
                'next_run' => $recurring->frequency->nextFromAnchor($anchor, $runDate)->toDateString(),
            ])->save();

            return $occurrence;
        });
    }

    public function generateAllDue(): int
    {
        $created = 0;

        RecurringTransaction::query()
            ->whereDate('next_run', '<=', now()->toDateString())
            ->where(fn ($q) => $q->whereNull('end_date')->orWhereColumn('end_date', '>=', 'next_run'))
            ->lazyById()
            ->each(function (RecurringTransaction $recurring) use (&$created) {
                $created += $this->generateDue($recurring);
            });

        return $created;
    }

    public function end(RecurringTransaction $recurring): void
    {
        $recurring->forceFill(['end_date' => now()->toDateString()])->save();
    }

    /**
     * Encerra uma série que ficou sem ocorrências: termina antes da próxima data,
     * então não lança nem aparece como prevista.
     */
    public function closeOrphan(RecurringTransaction $recurring): void
    {
        $recurring->forceFill([
            'end_date' => $recurring->next_run->toImmutable()->subDay()->toDateString(),
        ])->save();
    }

    public function projections(string $userId, string $month, array $filters = []): array
    {
        $start = CarbonImmutable::createFromFormat('!Y-m', $month)->startOfMonth();
        $end = $start->endOfMonth();
        $byPayment = ($filters['view'] ?? 'payment') === 'payment';

        if ($end->toDateString() < now()->toDateString()) {
            return [];
        }

        $active = fn ($q) => $q
            ->whereDate('next_run', '<=', $end->toDateString())
            ->where(fn ($q) => $q->whereNull('end_date')->orWhereDate('end_date', '>=', $start->subMonths(2)->toDateString()));

        $cards = Account::query()->where('user_id', $userId)->where('type', 'credit')->get()->keyBy('id');
        $out = [];

        // 1) Recorrências do próprio usuário: base é a ocorrência mais recente
        //    (mesmo "último valor" do lançamento automático).
        $own = RecurringTransaction::query()
            ->where('user_id', $userId)
            ->where($active)
            ->with('category:id,name,color,icon')
            ->get();

        foreach ($own as $recurring) {
            $last = Transaction::query()
                ->where('recurring_id', $recurring->id)
                ->orderByDesc('date')
                ->orderByDesc('created_at')
                ->with(['category:id,name,color,icon', 'paidBy:id,name'])
                ->first();

            // Série sem nenhuma ocorrência (todas excluídas): não há o que prever.
            if ($last === null) {
                continue;
            }

            $out = [...$out, ...$this->projectSeries($recurring, $last, false, $cards, $start, $end, $byPayment, $filters)];
        }

        // 2) Recorrências de outra pessoa divididas com este usuário (divisão aceita):
        //    a base é a cópia mais recente que chegou para ele (parte dele, conta e categoria dele).
        $shares = Share::query()
            ->where('recipient_user_id', $userId)
            ->where('source_type', 'recurring')
            ->where('status', 'accepted')
            ->get();

        foreach ($shares as $share) {
            $recurring = RecurringTransaction::query()->whereKey($share->source_id)->where($active)->first();
            if ($recurring === null) {
                continue;
            }

            $mirror = Transaction::query()
                ->where('user_id', $userId)
                ->whereIn('id', ShareLink::query()->where('share_id', $share->id)->whereNotNull('mirror_transaction_id')->select('mirror_transaction_id'))
                ->orderByDesc('date')
                ->orderByDesc('created_at')
                ->with(['category:id,name,color,icon', 'paidBy:id,name'])
                ->first();

            if ($mirror === null) {
                continue;
            }

            $out = [...$out, ...$this->projectSeries($recurring, $mirror, true, $cards, $start, $end, $byPayment, $filters)];
        }

        usort($out, fn (array $a, array $b) => [$b['payment_date'], $a['name']] <=> [$a['payment_date'], $b['name']]);

        return $out;
    }

    /**
     * Datas da série que caem no mês, montadas a partir de uma ocorrência-base.
     *
     * @param  \Illuminate\Support\Collection<string, Account>  $cards
     * @param  array<string, mixed>  $filters
     * @return list<array<string, mixed>>
     */
    private function projectSeries(
        RecurringTransaction $recurring,
        Transaction $base,
        bool $shared,
        $cards,
        CarbonImmutable $start,
        CarbonImmutable $end,
        bool $byPayment,
        array $filters,
    ): array {
        $accountId = $base->account_id;
        $type = $base->type;
        $categoryId = $base->category_id;

        if (($filters['account_id'] ?? null) && $filters['account_id'] !== $accountId) {
            return [];
        }
        if (($filters['category_id'] ?? null) && $filters['category_id'] !== $categoryId) {
            return [];
        }
        if (($filters['type'] ?? null) && $filters['type'] !== $type) {
            return [];
        }

        $card = $accountId !== null ? $cards->get($accountId) : null;
        $accountInfo = $accountId === null ? null : ($card?->only(['id', 'name', 'type'])
            ?? Account::query()->whereKey($accountId)->first(['id', 'name', 'type'])?->only(['id', 'name', 'type']));
        $anchor = ($recurring->anchor_date ?? $recurring->next_run)->toImmutable();
        $date = $recurring->next_run->toImmutable();
        $rows = [];

        for ($guard = 0; $guard < 400 && $date->toDateString() <= $end->toDateString(); $guard++) {
            if ($recurring->end_date !== null && $date->toDateString() > $recurring->end_date->toDateString()) {
                break;
            }

            // Mês em que conta: data da compra, ou vencimento da fatura no modo "por pagamento".
            $payDate = $card !== null && $byPayment && $card->isConfiguredCard()
                ? $this->cards->periodFor($card, $date)['due_date']
                : $date;

            if ($payDate->toDateString() >= $start->toDateString() && $payDate->toDateString() <= $end->toDateString()) {
                $rows[] = [
                    'id' => 'projected:'.$recurring->id.':'.$date->toDateString(),
                    'recurring_id' => $recurring->id,
                    'name' => $base->name,
                    'type' => $type,
                    'amount' => (float) $base->amount,
                    'total_amount' => $base->total_amount !== null ? (float) $base->total_amount : null,
                    'date' => $date->toDateString(),
                    'payment_date' => $payDate->toDateString(),
                    'account' => $accountInfo,
                    'paid_by_contact_id' => $base->paid_by_contact_id,
                    'paid_by' => $base->paidBy?->name,
                    'shared' => $shared,
                    'category' => $base->category?->only(['id', 'name', 'color', 'icon']),
                    'frequency' => $recurring->frequency->value,
                ];
            }

            $date = $recurring->frequency->nextFromAnchor($anchor, $date)->toImmutable();
        }

        return $rows;
    }

    private function shouldRun(RecurringTransaction $recurring, string $today): bool
    {
        $next = $recurring->next_run->toDateString();

        if ($next > $today) {
            return false;
        }

        return $recurring->end_date === null || $next <= $recurring->end_date->toDateString();
    }
}
