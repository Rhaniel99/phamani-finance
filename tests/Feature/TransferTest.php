<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Transfer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Transferência entre contas: muda os dois saldos, não é receita nem despesa, dá para desfazer.
 */
class TransferTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Account $bank;

    private Account $wallet;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-30 10:00:00');

        $this->user = User::factory()->create();
        $this->bank = $this->account('Bradesco', 'checking', 1000);
        $this->wallet = $this->account('Carteira', 'cash', 50);
    }

    private function account(string $name, string $type, float $balance = 0, ?User $user = null): Account
    {
        return Account::create([
            'user_id' => ($user ?? $this->user)->id,
            'name' => $name,
            'type' => $type,
            'balance' => $balance,
            'credit_limit' => $type === 'credit' ? 2000 : null,
            'closing_day' => $type === 'credit' ? 25 : null,
            'due_day' => $type === 'credit' ? 5 : null,
        ]);
    }

    /** @param array<string, mixed> $overrides */
    private function transfer(array $overrides = []): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($this->user)->post(route('transfers.store'), [
            'from_account_id' => $this->bank->id,
            'to_account_id' => $this->wallet->id,
            'amount' => 200,
            'date' => '2026-11-30',
            'description' => 'Saque',
            ...$overrides,
        ]);
    }

    public function test_moves_money_between_accounts_without_counting_as_income_or_expense(): void
    {
        $this->transfer()->assertSessionHasNoErrors()->assertRedirect();

        $this->assertSame('800.00', $this->bank->refresh()->balance);
        $this->assertSame('250.00', $this->wallet->refresh()->balance);

        $this->actingAs($this->user)
            ->get(route('transactions.index', ['month' => '2026-11']))
            ->assertInertia(fn (Assert $page) => $page
                ->has('transfers', 1)
                ->where('transfers.0.description', 'Saque')
                ->where('transfers.0.from_account.name', 'Bradesco')
                ->where('summary.income', fn ($v) => (float) $v === 0.0)
                ->where('summary.expense', fn ($v) => (float) $v === 0.0));

        // Com filtro de despesa, transferência não aparece (não é despesa).
        $this->actingAs($this->user)
            ->get(route('transactions.index', ['month' => '2026-11', 'type' => 'expense']))
            ->assertInertia(fn (Assert $page) => $page->has('transfers', 0));
    }

    public function test_undoing_returns_the_money(): void
    {
        $this->transfer();
        $transfer = Transfer::query()->sole();

        $this->actingAs($this->user)->delete(route('transfers.destroy', $transfer))->assertRedirect();

        $this->assertModelMissing($transfer);
        $this->assertSame('1000.00', $this->bank->refresh()->balance);
        $this->assertSame('50.00', $this->wallet->refresh()->balance);
    }

    public function test_rejects_cards_same_account_other_users_and_future_dates(): void
    {
        $card = $this->account('Elo', 'credit');
        $foreign = $this->account('Conta de outro', 'checking', 0, User::factory()->create());

        $this->transfer(['to_account_id' => $card->id])->assertSessionHasErrors('to_account_id');
        $this->transfer(['to_account_id' => $this->bank->id])->assertSessionHasErrors('to_account_id');
        $this->transfer(['to_account_id' => $foreign->id])->assertSessionHasErrors('to_account_id');
        $this->transfer(['date' => '2026-12-01'])->assertSessionHasErrors('date');
        $this->transfer(['amount' => 0])->assertSessionHasErrors('amount');

        $this->assertSame(0, Transfer::query()->count());
        $this->assertSame('1000.00', $this->bank->refresh()->balance);
    }

    public function test_other_users_cannot_undo(): void
    {
        $this->transfer();
        $transfer = Transfer::query()->sole();

        $this->actingAs(User::factory()->create())
            ->delete(route('transfers.destroy', $transfer))
            ->assertNotFound();

        $this->assertModelExists($transfer);
    }
}
