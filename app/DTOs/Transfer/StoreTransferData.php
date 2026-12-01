<?php

namespace App\DTOs\Transfer;

use App\Models\Account;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Spatie\LaravelData\Attributes\Validation\Max;
use Spatie\LaravelData\Attributes\Validation\Min;
use Spatie\LaravelData\Data;

class StoreTransferData extends Data
{
    public function __construct(
        public string $from_account_id,
        public string $to_account_id,

        #[Min(0.01)]
        public float $amount,

        public string $date,

        #[Max(120)]
        public ?string $description = null,
    ) {}

    /**
     * @return array<string, array<int, mixed>>
     */
    public static function rules(): array
    {
        // Dinheiro livre e cofre. Cartão não (pagar cartão é pagar a fatura) e vale também não
        // (o saldo do VR/VA não sai de lá).
        $ownAccount = Rule::exists('accounts', 'id')
            ->where('user_id', Auth::id())
            ->whereIn('type', Account::TRANSFER_TYPES);

        return [
            'from_account_id' => ['required', 'uuid', $ownAccount],
            'to_account_id' => ['required', 'uuid', 'different:from_account_id', $ownAccount],
            'date' => ['required', 'date', 'before_or_equal:today'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return [
            'to_account_id.different' => 'Escolha contas diferentes.',
            'from_account_id.exists' => 'Conta de origem inválida.',
            'to_account_id.exists' => 'Conta de destino inválida.',
            'date.before_or_equal' => 'A transferência não pode ser no futuro.',
        ];
    }
}
