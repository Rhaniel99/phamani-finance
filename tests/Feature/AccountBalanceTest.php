<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Saldo inicial e correção de saldo: mexem só no saldo, sem virar receita ou despesa.
 */
class AccountBalanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_initial_balance_is_not_income(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post(route('accounts.store'), [
            'name' => 'Sofisa',
            'type' => 'reserve',
            'balance' => '942.61',
        ])->assertSessionHasNoErrors();

        $account = Account::query()->where('name', 'Sofisa')->sole();
        $this->assertSame('942.61', $account->balance);
        $this->assertSame(0, Transaction::query()->count());
    }

    public function test_correcting_the_balance_and_leaving_it_untouched(): void
    {
        $user = User::factory()->create();
        $account = Account::create(['user_id' => $user->id, 'name' => 'Bradesco', 'type' => 'checking', 'balance' => 100]);

        $this->actingAs($user)
            ->put(route('accounts.update', $account), ['name' => 'Bradesco', 'balance' => -35.5])
            ->assertSessionHasNoErrors();
        $this->assertSame('-35.50', $account->refresh()->balance);

        // Sem balance (campo não mexido): saldo fica como está.
        $this->actingAs($user)
            ->put(route('accounts.update', $account), ['name' => 'Bradesco Itaú'])
            ->assertSessionHasNoErrors();
        $this->assertSame('-35.50', $account->refresh()->balance);
        $this->assertSame(0, Transaction::query()->count());
    }

    public function test_card_ignores_balance(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post(route('accounts.store'), [
            'name' => 'Elo', 'type' => 'credit', 'balance' => 500,
            'credit_limit' => 1000, 'closing_day' => 25, 'due_day' => 5,
        ])->assertSessionHasNoErrors();

        $this->assertSame('0.00', Account::query()->where('name', 'Elo')->sole()->balance);
    }
}
