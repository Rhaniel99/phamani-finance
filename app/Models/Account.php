<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $user_id
 * @property string $name
 * @property string $type
 * @property string $balance
 * @property string|null $credit_limit
 * @property int|null $closing_day
 * @property int|null $due_day
 * @property string|null $payment_account_id
 * @property string|null $goal_amount
 * @property \Illuminate\Support\Carbon|null $goal_date
 * @property string|null $auto_amount
 * @property int|null $auto_day
 * @property bool $auto_business_day
 * @property string|null $auto_from_account_id
 * @property string|null $auto_last_month
 */
class Account extends BaseModel
{
    protected $fillable = [
        'user_id',
        'name',
        'type',
        'balance',
        'credit_limit',
        'closing_day',
        'due_day',
        'payment_account_id',
        'goal_amount',
        'goal_date',
        'auto_amount',
        'auto_day',
        'auto_business_day',
        'auto_from_account_id',
        'auto_last_month',
    ];

    protected $casts = [
        'balance' => 'decimal:2',
        'credit_limit' => 'decimal:2',
        'closing_day' => 'integer',
        'due_day' => 'integer',
        'goal_amount' => 'decimal:2',
        'goal_date' => 'date:Y-m-d',
        'auto_amount' => 'decimal:2',
        'auto_day' => 'integer',
        'auto_business_day' => 'boolean',
    ];

    /** Tipos em que o dinheiro é livre: pagam fatura e acerto e contam no saldo disponível. */
    public const MONEY_TYPES = ['cash', 'checking', 'savings'];

    /**
     * Vale (VR/VA): dinheiro que só serve para comida. Recebe o crédito do benefício e paga
     * despesas, mas não paga fatura nem acerto, não entra em transferência e aparece à parte
     * do saldo disponível.
     */
    public function isBenefit(): bool
    {
        return $this->type === 'benefit';
    }

    /** Tipos que entram em transferência: dinheiro livre e cofre (guardar/resgatar). */
    public const TRANSFER_TYPES = [...self::MONEY_TYPES, 'reserve'];

    /**
     * Cofre: dinheiro guardado (reserva de emergência, viagem...). Fica fora do saldo disponível;
     * entra e sai por transferência (guardar/resgatar). Pode ter meta e "guardar todo mês".
     */
    public function isReserve(): bool
    {
        return $this->type === 'reserve';
    }

    /** Conta de dinheiro livre (não é cartão, vale nem cofre). */
    public function canMoveMoney(): bool
    {
        return in_array($this->type, self::MONEY_TYPES, true);
    }

    /**
     * Cartão de crédito: compras não mexem em saldo, vão para a fatura.
     */
    public function isCreditCard(): bool
    {
        return $this->type === 'credit';
    }

    /**
     * Cartão com fechamento e vencimento configurados (necessário para montar faturas).
     */
    public function isConfiguredCard(): bool
    {
        return $this->isCreditCard() && $this->closing_day !== null && $this->due_day !== null;
    }

    /** @return HasMany<CreditCardInvoice, $this> */
    public function invoices(): HasMany
    {
        return $this->hasMany(CreditCardInvoice::class);
    }

    /** Conta de onde sai o "guardar todo mês" do cofre. @return BelongsTo<Account, $this> */
    public function autoFromAccount(): BelongsTo
    {
        return $this->belongsTo(Account::class, 'auto_from_account_id');
    }

    /** @return BelongsTo<Account, $this> */
    public function paymentAccount(): BelongsTo
    {
        return $this->belongsTo(Account::class, 'payment_account_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<Transaction, $this> */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /** @return HasMany<RecurringTransaction, $this> */
    public function recurringTransactions(): HasMany
    {
        return $this->hasMany(RecurringTransaction::class);
    }
}
