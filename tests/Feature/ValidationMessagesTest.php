<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\ViewErrorBag;
use Tests\TestCase;

/**
 * Mensagens de validação em português e sem nome técnico de campo (ex.: "category id").
 */
class ValidationMessagesTest extends TestCase
{
    use RefreshDatabase;

    public function test_transaction_errors_name_the_field_in_portuguese(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('transactions.store'), [
                'description' => '',
                'amount' => 0,
                'type' => 'expense',
                'category_id' => '',
                'account_id' => '',
                'date' => '',
            ])
            ->assertSessionHasErrors([
                'description' => 'Dê um nome para a transação.',
                'amount' => 'O valor precisa ser maior que zero.',
                'category_id' => 'Escolha uma categoria.',
                'date' => 'Informe a data.',
            ]);
    }

    public function test_card_errors_say_what_is_missing(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->post(route('accounts.store'), ['name' => 'Nubank', 'type' => 'credit'])
            ->assertSessionHasErrors([
                'credit_limit' => 'Informe o limite do cartão.',
                'closing_day' => 'Informe o dia em que a fatura fecha.',
                'due_day' => 'Informe o dia de vencimento da fatura.',
            ]);
    }

    public function test_no_message_leaks_a_raw_field_name(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post(route('transfers.store'), []);

        // Com Inertia os erros podem vir na sessão como array, e não como ViewErrorBag.
        $errors = session('errors');
        $messages = $errors instanceof ViewErrorBag
            ? $errors->getBag('default')->all()
            : Arr::flatten((array) $errors);

        $this->assertNotEmpty($messages);
        foreach ($messages as $message) {
            $this->assertDoesNotMatchRegularExpression('/\b[a-z]+_[a-z_]+\b/', $message, $message);
        }
        $response->assertSessionHasErrors(['from_account_id', 'to_account_id', 'amount', 'date']);
    }
}
