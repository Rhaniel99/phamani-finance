<?php

namespace Tests\Feature;

use App\Interfaces\Services\ICategoryService;
use App\Models\Account;
use App\Models\Category;
use App\Models\Contact;
use App\Models\Transaction;
use App\Models\TransactionSplit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Despesa com destino no cofre (repor a reserva): conta como despesa do mês,
 * mas o valor pago entra no cofre. A parte da outra pessoa pode ser recebida direto no cofre.
 */
class ReserveRefillTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Account $picpay;

    private Account $reserve;

    private Contact $wife;

    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-01 10:00:00');

        $this->user = User::factory()->create();
        app(ICategoryService::class)->createDefaultsForUser($this->user->id);
        $this->category = Category::query()->where('user_id', $this->user->id)->where('type', 'expense')->firstOrFail();

        $this->picpay = Account::create(['user_id' => $this->user->id, 'name' => 'PicPay', 'type' => 'checking', 'balance' => 2000]);
        $this->reserve = Account::create(['user_id' => $this->user->id, 'name' => 'Reserva', 'type' => 'reserve', 'balance' => 8803.84]);
        $this->wife = Contact::create(['user_id' => $this->user->id, 'name' => 'Mozones']);
    }

    /** @param array<string, mixed> $overrides */
    private function refill(array $overrides = []): void
    {
        $this->actingAs($this->user)->post(route('transactions.store'), [
            'description' => 'Repor reserva',
            'amount' => 299.04,
            'type' => 'expense',
            'category_id' => $this->category->id,
            'account_id' => $this->picpay->id,
            'destination_account_id' => $this->reserve->id,
            'date' => '2026-12-01',
            'is_installment' => true,
            'installments_count' => 4,
            'amount_mode' => 'installment',
            'split' => [
                'mode' => 'equal',
                'participants' => [['contact_id' => null], ['contact_id' => $this->wife->id]],
                'paid_by_contact_id' => null,
            ],
            ...$overrides,
        ])->assertSessionHasNoErrors();
    }

    public function test_paid_parcel_counts_as_expense_and_the_full_value_goes_to_the_reserve(): void
    {
        $this->refill();

        $parcels = Transaction::query()->orderBy('installment_number')->get();
        $this->assertCount(4, $parcels);
        $this->assertSame([$this->reserve->id], $parcels->pluck('destination_account_id')->unique()->values()->all());

        // 1ª parcela (hoje) paga: sai do PicPay o valor cheio e entra no cofre.
        $this->assertSame('1700.96', $this->picpay->refresh()->balance);
        $this->assertSame('9102.88', $this->reserve->refresh()->balance);

        // Continua sendo despesa do mês (a sua parte).
        $this->actingAs($this->user)
            ->get(route('dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('kpis.expense.value', fn ($v) => (float) $v === 149.52));
    }

    public function test_receiving_her_part_straight_into_the_reserve(): void
    {
        $this->refill();

        $split = TransactionSplit::query()
            ->where('contact_id', $this->wife->id)
            ->whereHas('transaction', fn ($q) => $q->where('installment_number', 1))
            ->sole();

        $this->actingAs($this->user)->post(route('receivables.receive', $this->wife), [
            'split_ids' => [$split->id],
            'account_id' => $this->reserve->id,
            'date' => '2026-12-01',
        ])->assertSessionHasNoErrors();

        $this->assertSame('9252.40', $this->reserve->refresh()->balance);
    }

    public function test_deleting_takes_the_money_back_out_of_the_reserve(): void
    {
        $this->actingAs($this->user)->post(route('transactions.store'), [
            'description' => 'Repor reserva',
            'amount' => 100,
            'type' => 'expense',
            'category_id' => $this->category->id,
            'account_id' => $this->picpay->id,
            'destination_account_id' => $this->reserve->id,
            'date' => '2026-12-01',
        ])->assertSessionHasNoErrors();

        $this->assertSame('8903.84', $this->reserve->refresh()->balance);

        $this->actingAs($this->user)->delete(route('transactions.destroy', Transaction::query()->sole()));

        $this->assertSame('8803.84', $this->reserve->refresh()->balance);
        $this->assertSame('2000.00', $this->picpay->refresh()->balance);
    }

    public function test_destination_must_be_a_reserve_and_is_ignored_on_cards_and_income(): void
    {
        $this->actingAs($this->user)->post(route('transactions.store'), [
            'description' => 'X', 'amount' => 10, 'type' => 'expense', 'category_id' => $this->category->id,
            'account_id' => $this->picpay->id, 'destination_account_id' => $this->picpay->id, 'date' => '2026-12-01',
        ])->assertSessionHasErrors('destination_account_id');

        $card = Account::create([
            'user_id' => $this->user->id, 'name' => 'Elo', 'type' => 'credit', 'balance' => 0,
            'credit_limit' => 1000, 'closing_day' => 25, 'due_day' => 5,
        ]);
        $this->actingAs($this->user)->post(route('transactions.store'), [
            'description' => 'No cartão', 'amount' => 10, 'type' => 'expense', 'category_id' => $this->category->id,
            'account_id' => $card->id, 'destination_account_id' => $this->reserve->id, 'date' => '2026-12-01',
        ])->assertSessionHasNoErrors();

        $this->assertNull(Transaction::query()->where('name', 'No cartão')->sole()->destination_account_id);
        $this->assertSame('8803.84', $this->reserve->refresh()->balance);
    }
}
