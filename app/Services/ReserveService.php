<?php

namespace App\Services;

use App\DTOs\Transaction\StoreTransactionData;
use App\DTOs\Transfer\StoreTransferData;
use App\Enums\Category\Color;
use App\Enums\Category\Icon;
use App\Interfaces\Services\IReserveService;
use App\Interfaces\Services\ITransactionService;
use App\Interfaces\Services\ITransferService;
use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Support\Acerto;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;
use Throwable;

class ReserveService implements IReserveService
{
    /** Meses de despesa da reserva de emergência sugerida. */
    private const EMERGENCY_MONTHS = 6;

    public function __construct(
        protected ITransferService $transfers,
        protected ITransactionService $transactions,
    ) {}

    public function summary(Account $reserve, ?CarbonInterface $today = null): array
    {
        $today = CarbonImmutable::parse($today ?? now())->startOfDay();
        $saved = (float) $reserve->balance;
        $goal = $reserve->goal_amount !== null ? (float) $reserve->goal_amount : null;
        $remaining = $goal !== null ? max(0.0, round($goal - $saved, 2)) : null;

        $monthsLeft = null;
        $monthlyNeeded = null;
        if ($goal !== null && $reserve->goal_date !== null && $remaining > 0) {
            $deadline = CarbonImmutable::parse($reserve->goal_date);
            // Meses inteiros até a data (o mês atual conta se ainda dá para guardar nele).
            $monthsLeft = max(1, ($deadline->year - $today->year) * 12 + $deadline->month - $today->month + 1);
            $monthlyNeeded = round($remaining / $monthsLeft, 2);
        }

        $next = $this->nextAutoDate($reserve, $today);
        $autoAmount = $reserve->auto_amount !== null ? (float) $reserve->auto_amount : null;

        return [
            'saved' => $saved,
            'goal' => $goal,
            'goal_date' => $reserve->goal_date?->toDateString(),
            'percent' => $goal !== null && $goal > 0 ? min(100, (int) floor($saved / $goal * 100)) : null,
            'remaining' => $remaining,
            'months_left' => $monthsLeft,
            'monthly_needed' => $monthlyNeeded,
            'reached' => $goal !== null && $remaining <= 0,
            'auto' => $autoAmount === null ? null : [
                'amount' => $autoAmount,
                'day' => $reserve->auto_day,
                'business_day' => $reserve->auto_business_day,
                'from_account_id' => $reserve->auto_from_account_id,
                'next_date' => $next?->toDateString(),
                // Guardando todo mês esse valor, chega na meta até a data?
                'on_track' => $monthlyNeeded === null ? null : $autoAmount + 0.005 >= $monthlyNeeded,
            ],
        ];
    }

    public function scheduledDate(Account $reserve, string $month): ?CarbonImmutable
    {
        if ($reserve->auto_amount === null || $reserve->auto_day === null) {
            return null;
        }

        if ($reserve->auto_business_day) {
            return Acerto::nthBusinessDay($month, min($reserve->auto_day, 22));
        }

        $start = CarbonImmutable::createFromFormat('!Y-m', $month)->startOfMonth();

        return $start->setDay(min($reserve->auto_day, $start->daysInMonth));
    }

    public function syncAutoStart(Account $reserve, ?CarbonInterface $today = null): void
    {
        $today = CarbonImmutable::parse($today ?? now())->startOfDay();
        $month = $today->format('Y-m');
        $scheduled = $this->scheduledDate($reserve, $month);

        $reserve->forceFill([
            'auto_last_month' => $scheduled !== null && $today->greaterThan($scheduled) ? $month : null,
        ])->save();
    }

    public function runAutoSaves(?CarbonInterface $today = null): int
    {
        $today = CarbonImmutable::parse($today ?? now())->startOfDay();
        $month = $today->format('Y-m');
        $count = 0;

        Account::query()
            ->where('type', 'reserve')
            ->whereNotNull('auto_amount')
            ->whereNotNull('auto_from_account_id')
            ->where(fn ($q) => $q->whereNull('auto_last_month')->orWhere('auto_last_month', '<', $month))
            ->get()
            ->each(function (Account $reserve) use ($today, $month, &$count) {
                $scheduled = $this->scheduledDate($reserve, $month);
                if ($scheduled === null || $today->lessThan($scheduled)) {
                    return;
                }

                try {
                    $this->transfers->create($reserve->user_id, new StoreTransferData(
                        from_account_id: (string) $reserve->auto_from_account_id,
                        to_account_id: $reserve->id,
                        amount: (float) $reserve->auto_amount,
                        date: $today->toDateString(),
                        description: 'Guardar todo mês',
                    ));
                    $reserve->forceFill(['auto_last_month' => $month])->save();
                    $count++;
                } catch (Throwable $e) {
                    report($e);
                }
            });

        return $count;
    }

    public function updateBalance(Account $reserve, float $newBalance): ?Transaction
    {
        $diff = round($newBalance - (float) $reserve->balance, 2);

        if (abs($diff) < 0.005) {
            return null;
        }

        if ($diff < 0) {
            throw ValidationException::withMessages([
                'balance' => 'O valor é menor que o saldo atual. Para tirar dinheiro do cofre, use Resgatar.',
            ]);
        }

        /** @var Transaction */
        return $this->transactions->create($reserve->user_id, new StoreTransactionData(
            description: "Rendimento · {$reserve->name}",
            amount: $diff,
            type: 'income',
            category_id: $this->yieldCategory($reserve->user_id)->id,
            account_id: $reserve->id,
            date: now()->toDateString(),
        ));
    }

    public function emergencySuggestion(string $userId, ?CarbonInterface $today = null): array
    {
        $today = CarbonImmutable::parse($today ?? now());
        $total = 0.0;

        // Últimos 3 meses completos, pela data em que o dinheiro sai (como o painel).
        for ($i = 1; $i <= 3; $i++) {
            $month = $today->subMonthsNoOverflow($i);
            $total += (float) Transaction::query()
                ->where('user_id', $userId)
                ->where('type', 'expense')
                ->paidBetween($month->startOfMonth()->toDateString(), $month->endOfMonth()->toDateString())
                ->sum('amount');
        }

        $average = round($total / 3, 2);

        return [
            'monthly_average' => $average,
            'months' => self::EMERGENCY_MONTHS,
            'suggestion' => (float) (ceil($average * self::EMERGENCY_MONTHS / 100) * 100),
        ];
    }

    private function nextAutoDate(Account $reserve, CarbonImmutable $today): ?CarbonImmutable
    {
        $month = $today->format('Y-m');
        $scheduled = $this->scheduledDate($reserve, $month);

        if ($scheduled === null) {
            return null;
        }

        // Ainda não guardou este mês: a data deste mês vale mesmo que já tenha passado
        // (o runAutoSaves faz na próxima rodada, como "atrasada").
        $doneThisMonth = $reserve->auto_last_month !== null && $reserve->auto_last_month >= $month;

        return $doneThisMonth
            ? $this->scheduledDate($reserve, $today->addMonthNoOverflow()->format('Y-m'))
            : $scheduled;
    }

    private function yieldCategory(string $userId): Category
    {
        /** @var Category */
        return Category::query()->firstOrCreate(
            ['user_id' => $userId, 'name' => 'Rendimentos'],
            ['type' => 'income', 'color' => Color::TEAL->value, 'icon' => Icon::WALLET->value],
        );
    }
}
