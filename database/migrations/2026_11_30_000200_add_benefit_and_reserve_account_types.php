<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Novos tipos de conta: benefit (vale VR/VA) e reserve (cofre, usado na próxima etapa).
 * O "enum" do Laravel vira um CHECK no Postgres; recria com os tipos novos.
 */
return new class extends Migration
{
    private const OLD = ['checking', 'savings', 'credit', 'debt', 'cash', 'other'];

    private const NEW = [...self::OLD, 'benefit', 'reserve'];

    public function up(): void
    {
        $this->setTypes(self::NEW);
    }

    public function down(): void
    {
        $this->setTypes(self::OLD);
    }

    /**
     * @param  list<string>  $types
     */
    private function setTypes(array $types): void
    {
        if (DB::getDriverName() === 'pgsql') {
            $list = implode(', ', array_map(fn (string $t) => "'{$t}'", $types));
            DB::statement('ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_type_check');
            DB::statement("ALTER TABLE accounts ADD CONSTRAINT accounts_type_check CHECK (type IN ({$list}))");

            return;
        }

        // SQLite (testes): sem CHECK; quem valida é o DTO.
        Schema::table('accounts', function (Blueprint $table) {
            $table->string('type', 20)->default('checking')->change();
        });
    }
};
