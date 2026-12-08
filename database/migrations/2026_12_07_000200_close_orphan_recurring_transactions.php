<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Recorrências cujas ocorrências foram todas excluídas continuavam ativas: apareciam como
 * previstas (às vezes em dobro) e lançariam de novo na próxima data. Encerra essas séries.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('recurring_transactions')
            ->whereNull('end_date')
            ->whereNotExists(fn ($q) => $q->from('transactions')->whereColumn('transactions.recurring_id', 'recurring_transactions.id'))
            ->orderBy('id')
            ->each(function (object $row) {
                DB::table('recurring_transactions')->where('id', $row->id)->update([
                    'end_date' => date('Y-m-d', strtotime($row->next_run.' -1 day')),
                ]);
            });
    }

    public function down(): void
    {
        // Sem volta: não dá para saber quais séries estavam assim antes.
    }
};
