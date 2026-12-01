<?php

namespace Tests\Feature;

use App\Interfaces\Services\IAccountService;
use App\Interfaces\Services\ICategoryService;
use App\Models\Account;
use App\Models\Category;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Vale (VR/VA): recebe o crédito e paga despesas, mas fica fora do saldo disponível,
 * de transferências, faturas e acerto.
 */
class BenefitAccountTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Account $wallet;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-30 10:00:00');

        $this->user = User::factory()->create();
        $this->wallet = app(IAccountService::class)->createDefaultForUser($this->user->id);
        app(ICategoryService::class)->createDefaultsForUser($this->user->id);
        $this->wallet->update(['balance' => 300]);
    }

    private function benefit(): Account
    {
        $this->actingAs($this->user)
            ->post(route('accounts.store'), ['name' => 'Ticket', 'type' => 'benefit'])
            ->assertSessionHasNoErrors();

        return Account::query()->where('type', 'benefit')->sole();
    }

    private function category(string $type): Category
    {
        return Category::query()
            ->where('user_id', $this->user->id)
            ->whereIn('type', [$type, 'both'])
            ->firstOrFail();
    }

    public function test_benefit_credit_and_groceries_stay_apart_from_the_available_balance(): void
    {
        $ticket = $this->benefit();

        // Crédito do mês e rancho, os dois pagos.
        foreach ([['income', 800, 'Crédito Ticket'], ['expense', 600, 'Rancho']] as [$type, $amount, $name]) {
            $this->actingAs($this->user)->post(route('transactions.store'), [
                'description' => $name,
                'amount' => $amount,
                'type' => $type,
                'category_id' => $this->category($type)->id,
                'account_id' => $ticket->id,
                'date' => '2026-11-10',
            ])->assertSessionHasNoErrors();
        }

        $this->assertSame('200.00', $ticket->refresh()->balance);

        $this->actingAs($this->user)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('kpis.total_balance', fn ($v) => (float) $v === 300.0)
                ->where('kpis.benefit_balance', fn ($v) => (float) $v === 200.0)
                ->where('kpis.income.value', fn ($v) => (float) $v === 800.0)
                ->where('kpis.income.benefit', fn ($v) => (float) $v === 800.0)
                // O rancho é gasto de verdade: entra nas despesas.
                ->where('kpis.expense.value', fn ($v) => (float) $v === 600.0));
    }

    public function test_benefit_cannot_move_money(): void
    {
        $ticket = $this->benefit();

        // Transferência
        $this->actingAs($this->user)->post(route('transfers.store'), [
            'from_account_id' => $ticket->id,
            'to_account_id' => $this->wallet->id,
            'amount' => 50,
            'date' => '2026-11-30',
        ])->assertSessionHasErrors('from_account_id');

        // Conta padrão para pagar a fatura de um cartão
        $this->actingAs($this->user)->post(route('accounts.store'), [
            'name' => 'Elo',
            'type' => 'credit',
            'credit_limit' => 1000,
            'closing_day' => 25,
            'due_day' => 5,
            'payment_account_id' => $ticket->id,
        ])->assertSessionHasErrors('payment_account_id');
    }

    public function test_a_benefit_does_not_count_as_a_regular_account_when_deleting(): void
    {
        $this->benefit();

        $this->assertTrue(app(IAccountService::class)->deletionImpact($this->wallet)['is_last']);
    }
}
