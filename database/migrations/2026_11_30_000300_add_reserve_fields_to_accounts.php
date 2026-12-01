<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cofre (type = reserve): conta própria para guardar dinheiro, com meta opcional e
 * "guardar todo mês" automático. Poupanças existentes viram cofre.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('accounts', function (Blueprint $table) {
            // Meta: valor e data (os dois opcionais).
            $table->decimal('goal_amount', 12, 2)->nullable();
            $table->date('goal_date')->nullable();

            // Guardar todo mês: R$ auto_amount saindo de auto_from_account_id no dia auto_day
            // (ou no N-ésimo dia útil, se auto_business_day). auto_last_month evita repetir no mês.
            $table->decimal('auto_amount', 12, 2)->nullable();
            $table->unsignedTinyInteger('auto_day')->nullable();
            $table->boolean('auto_business_day')->default(false);
            $table->foreignUuid('auto_from_account_id')->nullable()->constrained('accounts')->nullOnDelete();
            $table->string('auto_last_month', 7)->nullable();
        });

        DB::table('accounts')->where('type', 'savings')->update(['type' => 'reserve']);
    }

    public function down(): void
    {
        DB::table('accounts')->where('type', 'reserve')->update(['type' => 'savings']);

        Schema::table('accounts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('auto_from_account_id');
            $table->dropColumn(['goal_amount', 'goal_date', 'auto_amount', 'auto_day', 'auto_business_day', 'auto_last_month']);
        });
    }
};
