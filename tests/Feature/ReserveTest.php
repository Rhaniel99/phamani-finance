<?php

namespace Tests\Feature;

use App\DTOs\Transaction\StoreTransactionData;
use App\Interfaces\Services\IAccountService;
use App\Interfaces\Services\ICategoryService;
use App\Interfaces\Services\IReserveService;
use App\Interfaces\Services\ITransactionService;
use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\Transfer;
use App\Models\User;
use App\Support\Acerto;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Cofre: conta própria fora do saldo disponível, com meta, "guardar todo mês" e rendimento.
 */
class ReserveTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Account $bank;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-30 10:00:00');

        $this->user = User::factory()->create();
        app(IAccountService::class)->createDefaultForUser($this->user->id);
        app(ICategoryService::class)->createDefaultsForUser($this->user->id);

        $this->bank = Account::create([
            'user_id' => $this->user->id,
            'name' => 'Bradesco',
            'type' => 'checking',
            'balance' => 1000,
        ]);
    }

    /** @param array<string, mixed> $overrides */
    private function createReserve(array $overrides = []): Account
    {
        $this->actingAs($this->user)->post(route('accounts.store'), [
            'name' => 'Reserva de emergência',
            'type' => 'reserve',
            'goal_amount' => 1000,
            'goal_date' => '2027-03-31',
            'auto_amount' => 100,
            'auto_day' => 10,
            'auto_business_day' => false,
            'auto_from_account_id' => $this->bank->id,
            ...$overrides,
        ])->assertSessionHasNoErrors();

        return Account::query()->where('type', 'reserve')->sole();
    }

    private function reserves(): IReserveService
    {
        return app(IReserveService::class);
    }

    public function test_monthly_save_runs_once_on_the_day_and_starts_next_month_if_the_day_passed(): void
    {
        $reserve = $this->createReserve();

        // Criado no dia 30 com dia 10: este mês já passou, começa em dezembro.
        $this->assertSame('2026-11', $reserve->auto_last_month);
        $this->assertSame(0, $this->reserves()->runAutoSaves(CarbonImmutable::parse('2026-11-30')));
        $this->assertSame(0, $this->reserves()->runAutoSaves(CarbonImmutable::parse('2026-12-09')));

        $this->assertSame(1, $this->reserves()->runAutoSaves(CarbonImmutable::parse('2026-12-10')));
        $this->assertSame(0, $this->reserves()->runAutoSaves(CarbonImmutable::parse('2026-12-15')));

        $this->assertSame('900.00', $this->bank->refresh()->balance);
        $this->assertSame('100.00', $reserve->refresh()->balance);
        $this->assertSame(1, Transfer::query()->count());

        // Guardar não é despesa.
        $this->assertSame(0, Transaction::query()->count());
    }

    public function test_summary_shows_progress_and_how_much_per_month(): void
    {
        $reserve = $this->createReserve();
        $reserve->update(['balance' => 100]);

        $summary = $this->reserves()->summary($reserve->refresh(), CarbonImmutable::parse('2026-12-15'));

        $this->assertSame(10, $summary['percent']);
        $this->assertEquals(900, $summary['remaining']);
        // Dezembro a março = 4 meses → 225/mês.
        $this->assertSame(4, $summary['months_left']);
        $this->assertEquals(225, $summary['monthly_needed']);
        $this->assertFalse($summary['auto']['on_track']);
        $this->assertSame('2026-12-10', $summary['auto']['next_date']);
    }

    public function test_business_day_schedule(): void
    {
        $reserve = $this->createReserve(['auto_day' => 6, 'auto_business_day' => true]);

        $this->assertSame('2026-12-08', $this->reserves()->scheduledDate($reserve, '2026-12')?->toDateString());
        $this->assertSame(Acerto::nthBusinessDay('2026-12', 5)->toDateString(), Acerto::deadline('2026-12')->toDateString());
    }

    public function test_reserve_stays_out_of_the_available_balance(): void
    {
        $reserve = $this->createReserve(['auto_amount' => null, 'auto_day' => null, 'auto_from_account_id' => null]);

        $this->actingAs($this->user)->post(route('transfers.store'), [
            'from_account_id' => $this->bank->id,
            'to_account_id' => $reserve->id,
            'amount' => 300,
            'date' => '2026-11-30',
        ])->assertSessionHasNoErrors();

        $this->actingAs($this->user)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('kpis.total_balance', fn ($v) => (float) $v === 700.0)
                ->where('kpis.reserve_balance', fn ($v) => (float) $v === 300.0));
    }

    public function test_updating_the_balance_launches_the_yield_as_income(): void
    {
        $reserve = $this->createReserve(['auto_amount' => null, 'auto_day' => null, 'auto_from_account_id' => null]);
        $reserve->update(['balance' => 100]);

        $this->actingAs($this->user)
            ->post(route('reserves.balance', $reserve), ['balance' => '112.50'])
            ->assertSessionHasNoErrors();

        $this->assertSame('112.50', $reserve->refresh()->balance);
        $yield = Transaction::query()->where('account_id', $reserve->id)->sole();
        $this->assertSame('income', $yield->type);
        $this->assertSame('12.50', $yield->amount);
        $this->assertSame('Rendimentos', Category::query()->find($yield->category_id)?->name);

        // Menor que o saldo: tem que resgatar.
        $this->actingAs($this->user)
            ->post(route('reserves.balance', $reserve), ['balance' => 50])
            ->assertSessionHasErrors('balance');
    }

    public function test_emergency_suggestion_is_six_months_of_average_expenses(): void
    {
        $category = Category::query()->where('user_id', $this->user->id)->where('type', 'expense')->firstOrFail();

        foreach (['2026-08-10' => 1000, '2026-09-10' => 2000, '2026-10-10' => 3000] as $date => $amount) {
            app(ITransactionService::class)->create($this->user->id, new StoreTransactionData(
                description: 'Despesa',
                amount: $amount,
                type: 'expense',
                category_id: $category->id,
                account_id: $this->bank->id,
                date: $date,
            ));
        }

        $this->actingAs($this->user)
            ->getJson(route('reserves.emergency'))
            ->assertOk()
            ->assertJson(['monthly_average' => 2000, 'months' => 6, 'suggestion' => 12000]);
    }

    public function test_monthly_save_must_come_from_a_money_account(): void
    {
        $ticket = Account::create(['user_id' => $this->user->id, 'name' => 'Ticket', 'type' => 'benefit', 'balance' => 0]);

        $this->actingAs($this->user)->post(route('accounts.store'), [
            'name' => 'Viagem',
            'type' => 'reserve',
            'auto_amount' => 100,
            'auto_day' => 10,
            'auto_from_account_id' => $ticket->id,
        ])->assertSessionHasErrors('auto_from_account_id');
    }
}
