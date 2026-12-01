<?php

namespace App\DTOs\Account;

use App\Models\Account;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

/**
 * Regras dos campos de cofre (meta e "guardar todo mês"), usadas na criação e na edição.
 */
final class ReserveRules
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public static function rules(): array
    {
        return [
            'goal_amount' => ['nullable', 'numeric', 'min:0.01'],
            'goal_date' => ['nullable', 'date', 'after:today'],
            'auto_amount' => ['nullable', 'numeric', 'min:0.01'],
            // Dia do mês (1–31) ou N-ésimo dia útil (1–22).
            'auto_day' => ['nullable', 'required_with:auto_amount', 'integer', 'between:1,31'],
            'auto_business_day' => ['boolean'],
            'auto_from_account_id' => [
                'nullable', 'uuid', 'required_with:auto_amount',
                Rule::exists('accounts', 'id')->where('user_id', Auth::id())->whereIn('type', Account::MONEY_TYPES),
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return [
            'goal_date.after' => 'A data da meta precisa ser no futuro.',
            'auto_day.required_with' => 'Escolha o dia.',
            'auto_from_account_id.required_with' => 'Escolha de qual conta sai.',
            'auto_from_account_id.exists' => 'Escolha uma conta de dinheiro (não cartão, vale ou cofre).',
        ];
    }
}
