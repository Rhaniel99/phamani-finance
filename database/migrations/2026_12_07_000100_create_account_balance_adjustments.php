<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Saldo inicial e correções manuais de saldo ("Saldo atual" ao editar a conta).
 * Não são receita nem despesa, mas entram no extrato da conta para o histórico fechar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_balance_adjustments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('account_id')->constrained('accounts')->cascadeOnDelete();
            $table->decimal('old_balance', 12, 2);
            $table->decimal('new_balance', 12, 2);
            $table->string('reason', 20); // initial | correction
            $table->timestamps();

            $table->index(['account_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_balance_adjustments');
    }
};
