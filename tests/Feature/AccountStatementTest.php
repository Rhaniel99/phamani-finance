<?php

namespace Tests\Feature;

use App\DTOs\Transaction\StoreTransactionData;
use App\Interfaces\Services\ICategoryService;
use App\Interfaces\Services\ITransactionService;
use App\Models\Account;
use App\Models\AccountBalanceAdjustment;
use App\Models\Category;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Extrato da conta: cada coisa que mexeu no saldo, com o saldo depois, fechando com o saldo atual.
 */
class AccountStatementTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-07 10:00:00');
        $this->user = User::factory()->create();
        app(ICategoryService::class)->createDefaultsForUser($this->user->id);
    }

    private function expense(Account $account, float $amount, string $date, string $name = 'Compra'): void
    {
        app(ITransactionService::class)->create($this->user->id, new StoreTransactionData(
            description: $name,
            amount: $amount,
            type: 'expense',
            category_id: Category::query()->where('user_id', $this->user->id)->where('type', 'expense')->firstOrFail()->id,
            account_id: $account->id,
            date: $date,
        ));
    }

    public function test_statement_lists_movements_with_running_balance(): void
    {
        // Saldo inicial pelo formulário: fica registrado.
        $this->actingAs($this->user)->post(route('accounts.store'), [
            'name' => 'Bradesco', 'type' => 'checking', 'balance' => 1000,
        ])->assertSessionHasNoErrors();
        $bank = Account::query()->where('name', 'Bradesco')->sole();
        $wallet = Account::create(['user_id' => $this->user->id, 'name' => 'Carteira', 'type' => 'cash', 'balance' => 0]);

        $this->expense($bank, 200, '2026-12-03', 'Mercado');
        $this->actingAs($this->user)->post(route('transfers.store'), [
            'from_account_id' => $bank->id, 'to_account_id' => $wallet->id, 'amount' => 100, 'date' => '2026-12-05',
        ])->assertSessionHasNoErrors();
        $this->expense($bank, 50, '2026-12-20', 'Futura');

        $this->actingAs($this->user)
            ->get(route('accounts.show', ['account' => $bank, 'month' => '2026-12']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('accounts/show')
                ->where('statement.opening_balance', fn ($v) => (float) $v === 0.0)
                ->where('statement.closing_balance', fn ($v) => (float) $v === 700.0)
                ->has('statement.entries', 3)
                // Mais recente primeiro.
                ->where('statement.entries.0.kind', 'transfer_out')
                ->where('statement.entries.0.balance_after', fn ($v) => (float) $v === 700.0)
                ->where('statement.entries.1.description', 'Mercado')
                ->where('statement.entries.1.balance_after', fn ($v) => (float) $v === 800.0)
                ->where('statement.entries.2.kind', 'adjustment')
                ->where('statement.entries.2.description', 'Saldo inicial')
                ->where('statement.before_history', null)
                // A despesa do dia 20 ainda não mexeu no saldo.
                ->has('statement.pending', 1)
                ->where('statement.pending.0.amount', fn ($v) => (float) $v === -50.0));
    }

    public function test_money_already_in_the_account_shows_as_before_history(): void
    {
        $bank = Account::create(['user_id' => $this->user->id, 'name' => 'Antiga', 'type' => 'checking', 'balance' => 500]);
        $this->expense($bank, 100, '2026-12-02');

        $this->actingAs($this->user)
            ->get(route('accounts.show', $bank))
            ->assertInertia(fn (Assert $page) => $page
                ->where('statement.before_history', fn ($v) => (float) $v === 500.0)
                ->where('statement.closing_balance', fn ($v) => (float) $v === 400.0));
    }

    public function test_balance_correction_is_recorded(): void
    {
        $bank = Account::create(['user_id' => $this->user->id, 'name' => 'Bradesco', 'type' => 'checking', 'balance' => 136.31]);

        $this->actingAs($this->user)
            ->put(route('accounts.update', $bank), ['name' => 'Bradesco', 'balance' => 337.88])
            ->assertSessionHasNoErrors();

        $adjustment = AccountBalanceAdjustment::query()->sole();
        $this->assertSame('correction', $adjustment->reason);
        $this->assertSame('136.31', $adjustment->old_balance);
        $this->assertSame('337.88', $adjustment->new_balance);
    }

    public function test_cards_redirect_and_other_users_cannot_see(): void
    {
        $card = Account::create([
            'user_id' => $this->user->id, 'name' => 'Elo', 'type' => 'credit', 'balance' => 0,
            'credit_limit' => 1000, 'closing_day' => 25, 'due_day' => 5,
        ]);
        $this->actingAs($this->user)->get(route('accounts.show', $card))
            ->assertRedirect(route('cards.show', ['account' => $card->id]));

        $bank = Account::create(['user_id' => $this->user->id, 'name' => 'Bradesco', 'type' => 'checking', 'balance' => 0]);
        $this->actingAs(User::factory()->create())->get(route('accounts.show', $bank))->assertNotFound();
    }
}
