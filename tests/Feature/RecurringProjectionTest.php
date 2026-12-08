<?php

namespace Tests\Feature;

use App\Interfaces\Services\ICategoryService;
use App\Interfaces\Services\IRecurringTransactionService;
use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Recorrências previstas: os meses futuros mostram as recorrências que ainda vão ser lançadas.
 */
class RecurringProjectionTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Account $bank;

    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-07 10:00:00');
        $this->user = User::factory()->create();
        app(ICategoryService::class)->createDefaultsForUser($this->user->id);
        $this->category = Category::query()->where('user_id', $this->user->id)->where('type', 'expense')->firstOrFail();
        $this->bank = Account::create(['user_id' => $this->user->id, 'name' => 'Bradesco', 'type' => 'checking', 'balance' => 0]);
    }

    private function recurring(Account $account, string $date, float $amount = 100): void
    {
        $this->actingAs($this->user)->post(route('transactions.store'), [
            'description' => 'Internet',
            'amount' => $amount,
            'type' => 'expense',
            'category_id' => $this->category->id,
            'account_id' => $account->id,
            'date' => $date,
            'is_recurring' => true,
            'frequency' => 'monthly',
        ])->assertSessionHasNoErrors();
    }

    private function month(string $month, string $view = 'payment'): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($this->user)->get(route('transactions.index', ['month' => $month, 'view' => $view]));
    }

    public function test_future_months_show_the_projected_occurrence_and_count_it(): void
    {
        $this->recurring($this->bank, '2026-12-05', 99.99);

        foreach (['2027-01', '2027-03'] as $month) {
            $this->month($month)->assertInertia(fn (Assert $page) => $page
                ->has('projected', 1)
                ->where('projected.0.name', 'Internet')
                ->where('projected.0.date', $month.'-05')
                ->where('summary.expense', fn ($v) => (float) $v === 99.99)
                ->where('summary.projected.count', 1)
                ->where('summary.due_count', 1));
        }

        // Mês que já passou: nada previsto. Dezembro: a de hoje já foi lançada.
        $this->month('2026-11')->assertInertia(fn (Assert $page) => $page->has('projected', 0));
        $this->month('2026-12')->assertInertia(fn (Assert $page) => $page->has('projected', 0));
    }

    public function test_after_it_is_launched_the_projection_disappears(): void
    {
        $this->recurring($this->bank, '2026-12-05');

        $this->travelTo('2027-01-05 08:00:00');
        app(IRecurringTransactionService::class)->generateAllDue();

        $this->month('2027-01')->assertInertia(fn (Assert $page) => $page
            ->has('projected', 0)
            ->where('summary.expense', fn ($v) => (float) $v === 100.0));
    }

    public function test_card_projection_falls_in_the_invoice_month(): void
    {
        $card = Account::create([
            'user_id' => $this->user->id, 'name' => 'Elo', 'type' => 'credit', 'balance' => 0,
            'credit_limit' => 1000, 'closing_day' => 25, 'due_day' => 5,
        ]);
        $this->recurring($card, '2026-12-10');

        // Compra de 10/01 fecha em 25/01 e vence em 05/02.
        $this->month('2027-02')->assertInertia(fn (Assert $page) => $page
            ->has('projected', 1)
            ->where('projected.0.date', '2027-01-10')
            ->where('projected.0.payment_date', '2027-02-05'));

        // "Por compra": pela data da compra.
        $this->month('2027-01', 'purchase')->assertInertia(fn (Assert $page) => $page
            ->has('projected', 1)
            ->where('projected.0.date', '2027-01-10'));
    }

    public function test_ended_recurrence_is_not_projected(): void
    {
        $this->recurring($this->bank, '2026-12-05');
        app(IRecurringTransactionService::class)->end(RecurringTransaction::query()->sole());

        $this->month('2027-01')->assertInertia(fn (Assert $page) => $page->has('projected', 0));
    }

    public function test_deleting_the_only_occurrence_ends_the_series(): void
    {
        $this->recurring($this->bank, '2026-12-05');
        $only = \App\Models\Transaction::query()->sole();

        $this->actingAs($this->user)->delete(route('transactions.destroy', $only))->assertRedirect();

        $this->month('2027-01')->assertInertia(fn (Assert $page) => $page->has('projected', 0));

        // E não volta a lançar na próxima data.
        $this->travelTo('2027-01-05 08:00:00');
        app(IRecurringTransactionService::class)->generateAllDue();
        $this->assertSame(0, \App\Models\Transaction::query()->count());
    }

    public function test_deleting_one_month_keeps_the_series(): void
    {
        $this->recurring($this->bank, '2026-11-05');
        $november = \App\Models\Transaction::query()->whereDate('date', '2026-11-05')->sole();

        $this->actingAs($this->user)->delete(route('transactions.destroy', $november))->assertRedirect();

        $this->month('2027-01')->assertInertia(fn (Assert $page) => $page->has('projected', 1));
    }

    public function test_launching_a_projection_creates_it_pending_to_edit(): void
    {
        $this->recurring($this->bank, '2026-12-05', 463.50);
        $recurring = RecurringTransaction::query()->sole();

        // Fevereiro: janeiro vem junto, na ordem.
        $this->actingAs($this->user)
            ->post(route('recurring.launch', $recurring), ['date' => '2027-02-05'])
            ->assertRedirect();

        $dates = \App\Models\Transaction::query()->orderBy('date')->get();
        $this->assertSame(['2026-12-05', '2027-01-05', '2027-02-05'], $dates->map(fn ($t) => $t->date->toDateString())->all());
        $this->assertNull($dates[2]->paid_at);
        $this->assertSame('2027-03-05', $recurring->fresh()->next_run->toDateString());

        // Já lançada: sai das previstas; a seguinte continua prevista.
        $this->month('2027-02')->assertInertia(fn (Assert $page) => $page->has('projected', 0));
        $this->month('2027-03')->assertInertia(fn (Assert $page) => $page->has('projected', 1));
    }

    public function test_launch_rejects_a_date_outside_the_series_and_other_users(): void
    {
        $this->recurring($this->bank, '2026-12-05');
        $recurring = RecurringTransaction::query()->sole();

        $this->actingAs($this->user)
            ->post(route('recurring.launch', $recurring), ['date' => '2027-01-06'])
            ->assertRedirect();
        $this->assertSame(1, \App\Models\Transaction::query()->count());

        $this->actingAs(User::factory()->create())
            ->post(route('recurring.launch', $recurring), ['date' => '2027-01-05'])
            ->assertNotFound();
        $this->assertSame(1, \App\Models\Transaction::query()->count());
    }
}
