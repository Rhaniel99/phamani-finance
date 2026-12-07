import { Head, router } from '@inertiajs/react';
import {
    ArrowDownLeft,
    ArrowLeftRight,
    ArrowUpRight,
    ChevronLeft,
    ChevronRight,
    Clock,
    CreditCard,
    HandCoins,
    History,
    PiggyBank,
    SlidersHorizontal,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ElementType } from 'react';
import { DashboardHeader } from '@/components/phamani/dashboard/dashboard-header';
import { CreateAccountDrawer } from '@/components/phamani/drawer/create-account-drawer';
import { Button } from '@/components/phamani/ui/button';
import { formatCurrency, formatDate, formatMonth } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import { show as accountShow } from '@/routes/accounts';
import { ACCOUNT_TYPE_LABELS } from '@/types/phamani';
import type { Account } from '@/types/phamani';

type EntryKind =
    | 'expense'
    | 'income'
    | 'to_reserve'
    | 'transfer_in'
    | 'transfer_out'
    | 'invoice'
    | 'received'
    | 'settlement_in'
    | 'settlement_out'
    | 'adjustment';

interface Entry {
    id: string;
    kind: EntryKind;
    date: string;
    description: string;
    detail: string | null;
    amount: number;
    balance_after: number;
    transaction_id: string | null;
}

interface PendingEntry {
    id: string;
    kind: EntryKind;
    date: string;
    description: string;
    amount: number;
}

interface Statement {
    month: string;
    opening_balance: number;
    closing_balance: number;
    current_balance: number;
    before_history: number | null;
    income: number;
    outcome: number;
    entries: Entry[];
    pending: PendingEntry[];
}

interface AccountPageProps {
    account: Pick<Account, 'id' | 'name' | 'type' | 'balance'>;
    statement: Statement;
    accounts: Account[];
}

const KIND: Record<EntryKind, { label: string; icon: ElementType }> = {
    expense: { label: 'Despesa', icon: ArrowUpRight },
    income: { label: 'Receita', icon: ArrowDownLeft },
    to_reserve: { label: 'Para o cofre', icon: PiggyBank },
    transfer_in: { label: 'Transferência', icon: ArrowLeftRight },
    transfer_out: { label: 'Transferência', icon: ArrowLeftRight },
    invoice: { label: 'Fatura paga', icon: CreditCard },
    received: { label: 'Reembolso', icon: HandCoins },
    settlement_in: { label: 'Acerto', icon: HandCoins },
    settlement_out: { label: 'Acerto', icon: HandCoins },
    adjustment: { label: 'Ajuste', icon: SlidersHorizontal },
};

function shiftMonth(month: string, delta: number): string {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayLabel(date: string): string {
    const d = new Date(`${date}T12:00:00`);
    return d.toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
    });
}

/**
 * Extrato da conta: tudo que mexeu no saldo no mês, com o saldo depois de cada movimento,
 * para comparar linha a linha com o app do banco.
 */
export default function AccountStatementPage({
    account,
    statement,
    accounts,
}: AccountPageProps) {
    const [editing, setEditing] = useState(false);
    const fullAccount = accounts.find((a) => a.id === account.id) ?? null;
    const isCurrentMonth =
        statement.month === new Date().toISOString().slice(0, 7);

    const days = useMemo(() => {
        const groups: { date: string; entries: Entry[] }[] = [];
        for (const entry of statement.entries) {
            const last = groups[groups.length - 1];
            if (last && last.date === entry.date) last.entries.push(entry);
            else groups.push({ date: entry.date, entries: [entry] });
        }
        return groups;
    }, [statement.entries]);

    function goTo(month: string) {
        router.get(
            accountShow.url(account.id),
            { month },
            { preserveScroll: true, preserveState: true, only: ['statement'] },
        );
    }

    return (
        <>
            <Head title={`Extrato · ${account.name}`} />

            <div className="mx-auto max-w-4xl p-6 md:p-8">
                <DashboardHeader
                    title={account.name}
                    subtitle={`${ACCOUNT_TYPE_LABELS[account.type]} · saldo hoje ${formatCurrency(statement.current_balance)}`}
                    onBack={() => router.visit(dashboard.url())}
                    actions={
                        fullAccount && (
                            <Button
                                variant="secondary"
                                className="h-12"
                                onClick={() => setEditing(true)}
                                title="Corrigir o saldo ou editar a conta"
                            >
                                <SlidersHorizontal className="h-5 w-5 md:mr-2" />
                                <span className="hidden md:inline">
                                    Corrigir saldo
                                </span>
                            </Button>
                        )
                    }
                />

                <div className="mb-6 flex items-center justify-between rounded-3xl border border-[#E8DCC4] bg-[#FBF7F1] p-2">
                    <button
                        type="button"
                        onClick={() => goTo(shiftMonth(statement.month, -1))}
                        className="rounded-2xl p-3 text-[#6B4E3D] hover:bg-[#E8DCC4]"
                        aria-label="Mês anterior"
                    >
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <span className="font-bold text-[#3D2817] capitalize">
                        {formatMonth(`${statement.month}-01`)}
                    </span>
                    <button
                        type="button"
                        onClick={() => goTo(shiftMonth(statement.month, 1))}
                        disabled={isCurrentMonth}
                        className="rounded-2xl p-3 text-[#6B4E3D] hover:bg-[#E8DCC4] disabled:opacity-30"
                        aria-label="Próximo mês"
                    >
                        <ChevronRight className="h-5 w-5" />
                    </button>
                </div>

                <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Stat
                        label="Início do mês"
                        value={statement.opening_balance}
                    />
                    <Stat label="Entradas" value={statement.income} tone="in" />
                    <Stat label="Saídas" value={statement.outcome} tone="out" />
                    <Stat
                        label={isCurrentMonth ? 'Agora' : 'Fim do mês'}
                        value={statement.closing_balance}
                        strong
                    />
                </div>

                {statement.pending.length > 0 && (
                    <div className="mb-6 rounded-3xl border border-dashed border-[#D4C5A9] p-4">
                        <p className="mb-2 flex items-center gap-2 text-sm font-bold text-[#6B4E3D]">
                            <Clock className="h-4 w-4" /> Ainda vai mexer no
                            saldo este mês
                        </p>
                        <ul className="space-y-1">
                            {statement.pending.map((p) => (
                                <li
                                    key={p.id}
                                    className="flex items-center justify-between gap-3 text-sm"
                                >
                                    <span className="text-[#8B7355]">
                                        {formatDate(p.date).slice(0, 5)}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate text-[#3D2817]">
                                        {p.description}
                                    </span>
                                    <Amount value={p.amount} />
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {days.length === 0 ? (
                    <p className="rounded-3xl border border-dashed border-[#D4C5A9] p-10 text-center text-[#8B7355]">
                        Nada mexeu no saldo desta conta neste mês.
                    </p>
                ) : (
                    <div className="space-y-6">
                        {days.map((day) => (
                            <section key={day.date}>
                                <div className="mb-2 flex items-baseline justify-between px-2">
                                    <h3 className="text-sm font-bold text-[#6B4E3D] capitalize">
                                        {dayLabel(day.date)}
                                    </h3>
                                    <span className="text-xs text-[#8B7355]">
                                        saldo no fim do dia{' '}
                                        <strong className="text-[#3D2817]">
                                            {formatCurrency(
                                                day.entries[0].balance_after,
                                            )}
                                        </strong>
                                    </span>
                                </div>
                                <ul className="divide-y divide-[#F5EFE6] overflow-hidden rounded-3xl border border-[#E8DCC4] bg-white">
                                    {day.entries.map((entry) => (
                                        <EntryRow
                                            key={entry.id}
                                            entry={entry}
                                        />
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                )}

                {statement.before_history !== null && (
                    <div className="mt-6 flex items-start gap-3 rounded-3xl bg-[#E8DCC4]/60 p-4 text-sm text-[#3D2817]">
                        <History className="mt-0.5 h-5 w-5 shrink-0 text-[#6B4E3D]" />
                        <div>
                            <strong>
                                Saldo antes do primeiro registro:{' '}
                                {formatCurrency(statement.before_history)}
                            </strong>
                            <p className="text-xs text-[#6B4E3D]">
                                Dinheiro que já estava na conta e nunca foi
                                lançado (ou uma correção feita antes do
                                histórico existir). Se não bate com o banco, use
                                “Corrigir saldo”.
                            </p>
                        </div>
                    </div>
                )}
            </div>

            {fullAccount && (
                <CreateAccountDrawer
                    isOpen={editing}
                    onClose={() => setEditing(false)}
                    accounts={accounts}
                    account={fullAccount}
                />
            )}
        </>
    );
}

function Stat({
    label,
    value,
    tone,
    strong = false,
}: {
    label: string;
    value: number;
    tone?: 'in' | 'out';
    strong?: boolean;
}) {
    return (
        <div
            className={cn(
                'rounded-2xl border p-4',
                strong
                    ? 'border-[#3D2817] bg-[#E8DCC4]'
                    : 'border-[#E8DCC4] bg-[#FBF7F1]',
            )}
        >
            <p className="text-xs text-[#8B7355]">{label}</p>
            <p
                className={cn(
                    'text-lg font-bold',
                    tone === 'in' && 'text-[#1F5428]',
                    tone === 'out' && 'text-[#A65D57]',
                    !tone && 'text-[#3D2817]',
                )}
            >
                {tone === 'in' && value > 0 ? '+ ' : ''}
                {formatCurrency(value)}
            </p>
        </div>
    );
}

function Amount({ value }: { value: number }) {
    return (
        <span
            className={cn(
                'shrink-0 font-bold',
                value >= 0 ? 'text-[#1F5428]' : 'text-[#3D2817]',
            )}
        >
            {value >= 0 ? '+ ' : '- '}
            {formatCurrency(Math.abs(value))}
        </span>
    );
}

function EntryRow({ entry }: { entry: Entry }) {
    const { label, icon: Icon } = KIND[entry.kind];

    return (
        <li className="flex items-center gap-3 px-4 py-3">
            <span
                className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl',
                    entry.amount >= 0
                        ? 'bg-[#E3F9E5] text-[#1F5428]'
                        : 'bg-[#F5EFE6] text-[#6B4E3D]',
                )}
            >
                <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-[#3D2817]">
                    {entry.description}
                </p>
                <p className="truncate text-xs text-[#8B7355]">
                    {label}
                    {entry.detail ? ` · ${entry.detail}` : ''}
                </p>
            </div>
            <div className="text-right">
                <Amount value={entry.amount} />
                <p className="text-xs text-[#8B7355]">
                    saldo {formatCurrency(entry.balance_after)}
                </p>
            </div>
        </li>
    );
}
