<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Despesa com destino no cofre: conta como despesa do mês (o dinheiro está comprometido),
 * mas quando é paga o valor entra no cofre em vez de sumir. Ex.: repor a reserva de emergência.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->foreignUuid('destination_account_id')->nullable()->after('account_id')
                ->constrained('accounts')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropConstrainedForeignId('destination_account_id');
        });
    }
};
