<?php

namespace App\Models;

/**
 * @property string $id
 * @property string $account_id
 * @property string $old_balance
 * @property string $new_balance
 * @property string $reason  initial | correction
 * @property \Illuminate\Support\Carbon $created_at
 */
class AccountBalanceAdjustment extends BaseModel
{
    protected $fillable = ['account_id', 'old_balance', 'new_balance', 'reason'];

    protected $casts = [
        'old_balance' => 'decimal:2',
        'new_balance' => 'decimal:2',
    ];
}
