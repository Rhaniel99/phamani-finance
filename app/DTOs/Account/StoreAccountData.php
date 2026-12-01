<?php

namespace App\DTOs\Account;

use App\Models\Account;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Spatie\LaravelData\Attributes\Validation\In;
use Spatie\LaravelData\Attributes\Validation\Max;
use Spatie\LaravelData\Data;

class StoreAccountData extends Data
{
    public function __construct(
        #[Max(100)]
        public string $name,

        #[In(['cash', 'checking', 'savings', 'credit', 'benefit', 'reserve'])]
        public string $type,

        /** Dinheiro que já estava na conta ao cadastrar. Não é receita. (Cartão ignora.) */
        public ?float $balance = null,

        // Só para cartão de crédito
        public ?float $credit_limit = null,
        public ?int $closing_day = null,
        public ?int $due_day = null,
        public ?string $payment_account_id = null,

        // Só para cofre
        public ?float $goal_amount = null,
        public ?string $goal_date = null,
        public ?float $auto_amount = null,
        public ?int $auto_day = null,
        public bool $auto_business_day = false,
        public ?string $auto_from_account_id = null,
    ) {}

    /**
     * @return array<string, array<int, mixed>>
     */
    public static function rules(): array
    {
        return [
            ...ReserveRules::rules(),
            'balance' => ['nullable', 'numeric', 'between:-99999999,99999999'],
            'credit_limit' => ['nullable', 'required_if:type,credit', 'numeric', 'min:0'],
            'closing_day' => ['nullable', 'required_if:type,credit', 'integer', 'between:1,31'],
            'due_day' => ['nullable', 'required_if:type,credit', 'integer', 'between:1,31'],
            'payment_account_id' => [
                'nullable', 'uuid',
                Rule::exists('accounts', 'id')->where('user_id', Auth::id())->whereIn('type', Account::MONEY_TYPES),
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return ReserveRules::messages();
    }
}
