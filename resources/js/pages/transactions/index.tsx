import { Head, router } from '@inertiajs/react';
import {
    ArrowLeftRight,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    CreditCard,
    Inbox,
    Plus,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CategoryIcon } from '@/components/phamani/category-icon';
import { DashboardHeader } from '@/components/phamani/dashboard/dashboard-header';
import { ShowTransactionDrawer } from '@/components/phamani/drawer/show-transaction-drawer';
import { NewTransactionModal } from '@/components/phamani/modal/new-transaction-modal';
import { TransferModal } from '@/components/phamani/modal/transfer-modal';
import { PaymentStatusBadge } from '@/components/phamani/payment-status-badge';
import { TagChips } from '@/components/phamani/tag-input';
import { Button } from '@/components/phamani/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTags } from '@/hooks/use-tags';
import { dayLabel, groupByDay as byPurchaseDay } from '@/lib/days';
import { formatCurrency, formatMonth, today } from '@/lib/format';
import {
    canMarkPaid,
    invoiceOf,
    paymentDate,
    paymentStatus,
} from '@/lib/payment';
import {
    displayAmount,
    isFullyReimbursed,
    isThirdParty,
    receivableSplits,
} from '@/lib/split';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import { launch as launchRecurring } from '@/routes/recurring';
import { destroy as destroyTransfer } from '@/routes/transfers';
import {
    index as transactionsIndex,
    pay as payTransaction,
} from '@/routes/transactions';
import type {
    Account,
    Category,
    Paginated,
    Transaction,
    TransactionFilters,
    ProjectedTransaction,
    TransactionKind,
    Transfer,
    TransactionsSummary,
} from '@/types/phamani';

interface TransactionsPageProps {
    transactions: Paginated<Transaction>;
    summary: TransactionsSummary | null;
    filters: TransactionFilters;
    accounts: Account[];
    categories: Category[];
    /** Transferências do mês (vazio com filtros de receita/despesa ou "todo o período"). */
    transfers?: Transfer[];
    /** Recorrências previstas do mês (ainda não lançadas). */
    projected?: ProjectedTransaction[];
}

const STATUSES: Array<{
    value: NonNullable<TransactionFilters['status']>;
    label: string;
}> = [
    { value: 'overdue', label: 'Atrasadas' },
    { value: 'pending', label: 'Pendentes' },
    { value: 'paid', label: 'Pagas' },
];

const KINDS: Array<{ value: TransactionKind; label: string }> = [
    { value: 'split', label: 'Divididas' },
    { value: 'installment', label: 'Parceladas' },
    { value: 'recurring', label: 'Recorrentes' },
    { value: 'shared', label: 'Compartilhadas comigo' },
];

function currentMonth(): string {
    return today().slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "Telefone (3/4)" → "Telefone" (a parcela já aparece na etiqueta). */
function cleanName(name: string): string {
    return name.replace(/\s\(\d+\/\d+\)$/, '');
}

/** Cabeçalho do dia: Hoje, Ontem, Amanhã ou "qui, 04 dez" (+ ano se não for o atual). */
type ListEntry =
    | { kind: 'row'; transaction: Transaction }
    | { kind: 'transfer'; transfer: Transfer }
    | { kind: 'projected'; projected: ProjectedTransaction }
    | {
          kind: 'invoice';
          key: string;
          label: string;
          items: Transaction[];
          total: number;
      };

/**
 * Agrupa por dia. "Por pagamento": compra no cartão vai para o dia em que a fatura vence
 * e as compras de uma mesma fatura viram um bloco só (que abre para mostrar as compras).
 */
function groupByDay(
    items: Transaction[],
    byPayment: boolean,
    transfers: Transfer[] = [],
    projected: ProjectedTransaction[] = [],
) {
    const dateOf = (t: Transaction) =>
        byPayment ? paymentDate(t) : t.date.slice(0, 10);

    // Ordem estável: mais recente primeiro, mantendo a ordem do servidor no empate.
    const sorted = items
        .map((t, i) => ({ t, i }))
        .sort((a, b) =>
            dateOf(a.t) === dateOf(b.t)
                ? a.i - b.i
                : dateOf(a.t) < dateOf(b.t)
                  ? 1
                  : -1,
        )
        .map(({ t }) => t);

    const groups: Array<{ date: string; entries: ListEntry[]; net: number }> =
        [];

    for (const t of sorted) {
        const date = dateOf(t);
        let group = groups.at(-1);

        if (!group || group.date !== date) {
            group = { date, entries: [], net: 0 };
            groups.push(group);
        }

        const signed = (t.type === 'income' ? 1 : -1) * Number(t.amount);
        group.net += signed;

        const invoice = byPayment ? invoiceOf(t) : null;
        if (!invoice) {
            group.entries.push({ kind: 'row', transaction: t });
            continue;
        }

        let block = group.entries.find(
            (e) => e.kind === 'invoice' && e.key === invoice.key,
        );
        if (!block) {
            block = { kind: 'invoice', ...invoice, items: [], total: 0 };
            group.entries.push(block);
        }
        if (block.kind === 'invoice') {
            block.items.push(t);
            block.total += -signed;
        }
    }

    // Recorrências previstas: entram no dia (no da fatura, se for no cartão) e no saldo do dia.
    for (const p of projected) {
        const date = byPayment ? p.payment_date : p.date;
        let group = groups.find((g) => g.date === date);
        if (!group) {
            group = { date, entries: [], net: 0 };
            groups.push(group);
        }
        group.entries.push({ kind: 'projected', projected: p });
        group.net += (p.type === 'income' ? 1 : -1) * p.amount;
    }

    // Transferências: entram no dia, sem mudar o saldo do dia (o dinheiro só mudou de conta).
    for (const transfer of transfers) {
        const date = transfer.date.slice(0, 10);
        let group = groups.find((g) => g.date === date);
        if (!group) {
            group = { date, entries: [], net: 0 };
            groups.push(group);
        }
        group.entries.unshift({ kind: 'transfer', transfer });
    }
    groups.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    return groups;
}

export default function TransactionsIndex({
    transactions,
    summary,
    filters,
    accounts,
    categories,
    transfers = [],
    projected = [],
}: TransactionsPageProps) {
    const [isTransferOpen, setIsTransferOpen] = useState(false);
    const [selected, setSelected] = useState<Transaction | null>(null);
    const [isNewTransactionOpen, setIsNewTransactionOpen] = useState(false);
    const [editing, setEditing] = useState<Transaction | null>(null);
    const [search, setSearch] = useState(filters.search ?? '');
    const [loadingMore, setLoadingMore] = useState(false);
    // Trocando mês/filtro: a lista atual fica esmaecida até chegar a nova.
    const [loadingList, setLoadingList] = useState(false);
    const [launching, setLaunching] = useState<string | null>(null);

    /**
     * Prevista não existe ainda: lança agora (pendente) e já abre a edição,
     * para ajustar o valor antes do dia.
     */
    function launchProjected(p: ProjectedTransaction) {
        setLaunching(p.id);
        router.post(
            launchRecurring.url(p.recurring_id),
            { date: p.date },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    const launched = (
                        page.props.transactions as Paginated<Transaction>
                    ).data.find(
                        (t) =>
                            t.recurring_id === p.recurring_id &&
                            t.date.slice(0, 10) === p.date,
                    );
                    if (launched) setEditing(launched);
                },
                onFinish: () => setLaunching(null),
            },
        );
    }

    const isAll = filters.all === '1';
    const month = filters.month ?? currentMonth();
    const todayStr = today();

    // "Carregar mais": páginas seguintes são somadas às já exibidas; a 1ª página
    // (nova busca/filtro ou depois de salvar) recomeça a lista.
    const [list, setList] = useState({
        source: transactions,
        items: transactions.data,
    });
    if (list.source !== transactions) {
        const items =
            transactions.current_page > 1
                ? [
                      ...list.items,
                      ...transactions.data.filter(
                          (t) => !list.items.some((i) => i.id === t.id),
                      ),
                  ]
                : transactions.data;
        setList({ source: transactions, items });
    }

    function visit(next: TransactionFilters) {
        const clean = Object.fromEntries(
            Object.entries(next).filter(([, v]) => v),
        );

        router.get(transactionsIndex.url(), clean, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setLoadingList(true),
            onFinish: () => setLoadingList(false),
            // Transferências também dependem do mês e dos filtros.
            only: [
                'transactions',
                'summary',
                'filters',
                'transfers',
                'projected',
            ],
        });
    }

    const tags = useTags();

    function applyFilter<K extends keyof TransactionFilters>(
        key: K,
        value?: TransactionFilters[K],
    ) {
        visit({ ...filters, [key]: value });
    }

    function goToMonth(next: string) {
        visit({ ...filters, month: next, all: undefined });
    }

    // Busca com pequeno atraso para não recarregar a cada tecla.
    useEffect(() => {
        if ((filters.search ?? '') === search) return;

        const timer = setTimeout(() => applyFilter('search', search), 350);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    function loadMore() {
        if (!transactions.next_page_url) return;

        router.get(
            transactions.next_page_url,
            {},
            {
                preserveState: true,
                preserveScroll: true,
                only: ['transactions'],
                onStart: () => setLoadingMore(true),
                onFinish: () => setLoadingMore(false),
            },
        );
    }

    const hasFilters = !!(
        filters.account_id ||
        filters.category_id ||
        filters.tag_id ||
        filters.type ||
        filters.search ||
        filters.kind ||
        filters.status
    );
    const byPayment = !isAll && filters.view !== 'purchase';
    const groups = groupByDay(
        list.items,
        byPayment,
        isAll ? [] : transfers,
        isAll ? [] : projected,
    );

    return (
        <>
            <Head title="Transações" />

            <div className="mx-auto max-w-5xl px-4 pt-4 pb-24 sm:p-6 md:p-8">
                <DashboardHeader
                    title="Transações"
                    subtitle={isAll ? 'Todo o período' : 'Mês a mês'}
                    onBack={() => router.visit(dashboard.url())}
                    actions={
                        <div className="flex w-full gap-2 sm:w-auto">
                            <Button
                                variant="secondary"
                                onClick={() => setIsTransferOpen(true)}
                                className="h-11 flex-1 px-3 sm:flex-none md:h-12 md:px-6"
                                title="Transferir entre contas"
                            >
                                <ArrowLeftRight className="mr-2 h-4 w-4 md:h-5 md:w-5" />
                                Transferir
                            </Button>
                            <Button
                                variant="primary"
                                onClick={() => setIsNewTransactionOpen(true)}
                                className="h-11 flex-1 px-3 sm:flex-none md:h-12 md:px-6"
                            >
                                <Plus className="mr-2 h-4 w-4 md:h-5 md:w-5" />
                                Nova transação
                            </Button>
                        </div>
                    }
                />

                {/* Mês */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 md:mb-6">
                    <div className="flex w-full items-center gap-2 sm:w-auto">
                        <button
                            type="button"
                            onClick={() =>
                                goToMonth(
                                    shiftMonth(
                                        isAll ? currentMonth() : month,
                                        -1,
                                    ),
                                )
                            }
                            aria-label="Mês anterior"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DCC4] bg-white text-[#6B4E3D] hover:bg-[#FBF7F1]"
                        >
                            <ChevronLeft className="h-5 w-5" />
                        </button>
                        <h2 className="min-w-0 flex-1 truncate text-center text-lg font-bold text-[#3D2817] capitalize sm:min-w-48 sm:flex-none sm:text-xl">
                            {isAll ? 'Todo o período' : formatMonth(month)}
                        </h2>
                        <button
                            type="button"
                            onClick={() =>
                                goToMonth(
                                    shiftMonth(
                                        isAll ? currentMonth() : month,
                                        1,
                                    ),
                                )
                            }
                            aria-label="Próximo mês"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DCC4] bg-white text-[#6B4E3D] hover:bg-[#FBF7F1]"
                        >
                            <ChevronRight className="h-5 w-5" />
                        </button>
                        {(isAll || month !== currentMonth()) && (
                            <button
                                type="button"
                                onClick={() => goToMonth(currentMonth())}
                                className="ml-1 shrink-0 rounded-xl px-2 py-2.5 text-sm font-medium whitespace-nowrap text-[#6B4F3A] hover:bg-[#E8DCC4] sm:px-3"
                            >
                                Este mês
                            </button>
                        )}
                    </div>

                    <div className="flex w-full items-center gap-2 sm:w-auto">
                        {!isAll && (
                            <div
                                role="group"
                                aria-label="Ver o mês"
                                className="flex flex-1 rounded-2xl border border-[#E8DCC4] bg-white p-1 text-sm sm:flex-none"
                            >
                                {(
                                    [
                                        ['payment', 'Por pagamento'],
                                        ['purchase', 'Por compra'],
                                    ] as const
                                ).map(([value, label]) => {
                                    const active =
                                        (filters.view ?? 'payment') === value;
                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            aria-pressed={active}
                                            title={
                                                value === 'payment'
                                                    ? 'Mês em que o dinheiro sai: compras no cartão entram no mês da fatura'
                                                    : 'Pela data da compra'
                                            }
                                            onClick={() =>
                                                visit({
                                                    ...filters,
                                                    view:
                                                        value === 'payment'
                                                            ? undefined
                                                            : value,
                                                })
                                            }
                                            className={cn(
                                                'flex-1 rounded-xl px-3 py-2 font-medium whitespace-nowrap transition-colors sm:flex-none sm:py-1.5',
                                                active
                                                    ? 'bg-[#3D2817] text-[#F5EFE6]'
                                                    : 'text-[#6B4E3D] hover:bg-[#FBF7F1]',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() =>
                                visit({
                                    ...filters,
                                    all: isAll ? undefined : '1',
                                    month: isAll ? currentMonth() : undefined,
                                })
                            }
                            aria-pressed={isAll}
                            title="Todo o período"
                            className={cn(
                                'shrink-0 rounded-2xl border px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-4 sm:py-2',
                                isAll
                                    ? 'border-[#3D2817] bg-[#3D2817] text-[#F5EFE6]'
                                    : 'border-[#E8DCC4] bg-white text-[#3D2817] hover:bg-[#FBF7F1]',
                            )}
                        >
                            <span className="sm:hidden">Tudo</span>
                            <span className="hidden sm:inline">
                                Todo o período
                            </span>
                        </button>
                    </div>
                </div>

                {/* Resumo do mês */}
                {summary && (
                    <div
                        className={cn(
                            'mb-6 grid grid-cols-2 gap-3',
                            summary.overdue_count > 0
                                ? 'md:grid-cols-5'
                                : 'md:grid-cols-4',
                        )}
                    >
                        <SummaryCard
                            label="Receitas"
                            value={summary.income}
                            tone="income"
                            hint={
                                summary.projected?.income
                                    ? `inclui ${formatCurrency(summary.projected.income)} previstos`
                                    : undefined
                            }
                        />
                        <SummaryCard
                            label="Despesas"
                            value={summary.expense}
                            tone="expense"
                            hint={
                                summary.projected?.expense
                                    ? `inclui ${formatCurrency(summary.projected.expense)} previstos`
                                    : undefined
                            }
                        />
                        <SummaryCard
                            label="Saldo do mês"
                            value={summary.balance}
                            tone={summary.balance >= 0 ? 'income' : 'expense'}
                        />
                        <SummaryCard
                            label={`A vencer${summary.due_count ? ` (${summary.due_count})` : ''}`}
                            value={summary.due}
                            tone="muted"
                        />
                        {summary.overdue_count > 0 && (
                            <button
                                type="button"
                                onClick={() => applyFilter('status', 'overdue')}
                                className="col-span-2 text-left md:col-span-1"
                            >
                                <SummaryCard
                                    label={`Atrasadas (${summary.overdue_count})`}
                                    value={summary.overdue}
                                    tone="expense"
                                    highlight
                                />
                            </button>
                        )}
                    </div>
                )}

                {/* Busca e filtros */}
                <div className="sticky top-0 z-10 -mx-4 mb-4 space-y-3 bg-[#F5EFE6]/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6 md:-mx-8 md:px-8">
                    <div className="relative">
                        <Search className="absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#8B7355]" />
                        <label htmlFor="tx-search" className="sr-only">
                            Buscar transações
                        </label>
                        <input
                            id="tx-search"
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Buscar: Uber, Caixa, mercado…"
                            className="w-full rounded-2xl border-2 border-[#E8DCC4] bg-white py-3 pr-4 pl-11 text-[#3D2817] placeholder:text-[#B8A48A] focus:border-[#6B4E3D] focus:outline-none"
                        />
                    </div>

                    <div className="scrollbar-hide flex items-center gap-2 overflow-x-auto pb-1">
                        <FilterPill
                            label={
                                accounts.find(
                                    (a) => a.id === filters.account_id,
                                )?.name ?? 'Conta'
                            }
                            active={!!filters.account_id}
                            options={accounts.map((a) => ({
                                value: a.id,
                                label: a.name,
                            }))}
                            allLabel="Todas as contas"
                            onSelect={(v) => applyFilter('account_id', v)}
                        />
                        <FilterPill
                            label={
                                categories.find(
                                    (c) => c.id === filters.category_id,
                                )?.name ?? 'Categoria'
                            }
                            active={!!filters.category_id}
                            options={categories.map((c) => ({
                                value: c.id,
                                label: c.name,
                            }))}
                            allLabel="Todas as categorias"
                            onSelect={(v) => applyFilter('category_id', v)}
                        />
                        {tags.length > 0 && (
                            <FilterPill
                                label={
                                    tags.find((t) => t.id === filters.tag_id)
                                        ?.name ?? 'Tag'
                                }
                                active={!!filters.tag_id}
                                options={tags.map((t) => ({
                                    value: t.id,
                                    label: t.name,
                                }))}
                                allLabel="Todas as tags"
                                onSelect={(v) => applyFilter('tag_id', v)}
                            />
                        )}
                        <FilterPill
                            label={
                                filters.type === 'income'
                                    ? 'Receitas'
                                    : filters.type === 'expense'
                                      ? 'Despesas'
                                      : 'Tipo'
                            }
                            active={!!filters.type}
                            options={[
                                { value: 'income', label: 'Receitas' },
                                { value: 'expense', label: 'Despesas' },
                            ]}
                            allLabel="Receitas e despesas"
                            onSelect={(v) =>
                                applyFilter(
                                    'type',
                                    v as TransactionFilters['type'],
                                )
                            }
                        />

                        <span className="mx-1 h-6 w-px shrink-0 bg-[#D4C5A9]" />

                        {STATUSES.map((st) => (
                            <Chip
                                key={st.value}
                                active={filters.status === st.value}
                                onClick={() =>
                                    applyFilter(
                                        'status',
                                        filters.status === st.value
                                            ? undefined
                                            : st.value,
                                    )
                                }
                            >
                                {st.label}
                            </Chip>
                        ))}

                        <span className="mx-1 h-6 w-px shrink-0 bg-[#D4C5A9]" />

                        {KINDS.map((k) => (
                            <Chip
                                key={k.value}
                                active={filters.kind === k.value}
                                onClick={() =>
                                    applyFilter(
                                        'kind',
                                        filters.kind === k.value
                                            ? undefined
                                            : k.value,
                                    )
                                }
                            >
                                {k.label}
                            </Chip>
                        ))}

                        {hasFilters && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    visit({
                                        month: filters.month,
                                        all: filters.all,
                                    });
                                }}
                                className="flex shrink-0 items-center gap-1 px-3 py-2 text-sm whitespace-nowrap text-[#8B7355] hover:text-[#3D2817]"
                            >
                                <X className="h-4 w-4" /> Limpar
                            </button>
                        )}
                    </div>
                </div>

                {/* Lista agrupada por dia */}
                {loadingList && groups.length === 0 ? (
                    <ListSkeleton />
                ) : groups.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-[#D4C5A9] px-6 py-12 text-center">
                        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E8DCC4] text-[#6B4E3D]">
                            {hasFilters ? (
                                <Search className="h-6 w-6" aria-hidden />
                            ) : (
                                <Inbox className="h-6 w-6" aria-hidden />
                            )}
                        </span>
                        <p className="font-semibold text-[#3D2817]">
                            {hasFilters
                                ? 'Nenhuma transação com esses filtros.'
                                : isAll
                                  ? 'Nenhuma transação ainda.'
                                  : 'Nenhuma transação neste mês.'}
                        </p>
                        <p className="max-w-xs text-sm text-[#8B7355]">
                            {hasFilters
                                ? 'Tente outro filtro ou limpe a busca.'
                                : 'Lance uma despesa ou receita para começar.'}
                        </p>
                        {hasFilters ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    visit({
                                        month: filters.month,
                                        all: filters.all,
                                    });
                                }}
                                className="mt-1 rounded-xl border-2 border-[#D4C5A9] px-4 py-2.5 text-sm font-semibold text-[#6B4E3D] hover:bg-[#FBF7F1]"
                            >
                                Limpar filtros
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setIsNewTransactionOpen(true)}
                                className="mt-1 inline-flex items-center gap-2 rounded-xl bg-[#3D2817] px-4 py-2.5 text-sm font-semibold text-[#F5EFE6] hover:bg-[#543924]"
                            >
                                <Plus className="h-4 w-4" aria-hidden />
                                Nova transação
                            </button>
                        )}
                    </div>
                ) : (
                    <div
                        aria-busy={loadingList}
                        className={cn(
                            'space-y-6 transition-opacity',
                            loadingList && 'pointer-events-none opacity-50',
                        )}
                    >
                        {groups.map((group) => (
                            <section key={group.date}>
                                <div className="mb-2 flex items-baseline justify-between px-2">
                                    <h3 className="text-sm font-bold text-[#6B4E3D]">
                                        {dayLabel(group.date)}
                                        {group.date > todayStr && (
                                            <span className="ml-2 text-xs font-medium text-[#8B7355]">
                                                agendado
                                            </span>
                                        )}
                                    </h3>
                                    <span
                                        className={cn(
                                            'text-xs font-bold',
                                            group.net >= 0
                                                ? 'text-[#1F5428]'
                                                : 'text-[#8B7355]',
                                        )}
                                    >
                                        {group.net >= 0 ? '+' : '-'}{' '}
                                        {formatCurrency(Math.abs(group.net))}
                                    </span>
                                </div>
                                <ul className="divide-y divide-[#E8DCC4] overflow-hidden rounded-3xl border border-[#E8DCC4] bg-white shadow-sm">
                                    {group.entries.map((entry) =>
                                        entry.kind === 'projected' ? (
                                            <ProjectedRow
                                                key={entry.projected.id}
                                                projected={entry.projected}
                                                launching={
                                                    launching ===
                                                    entry.projected.id
                                                }
                                                onLaunch={() =>
                                                    launchProjected(
                                                        entry.projected,
                                                    )
                                                }
                                            />
                                        ) : entry.kind === 'transfer' ? (
                                            <TransferRow
                                                key={entry.transfer.id}
                                                transfer={entry.transfer}
                                            />
                                        ) : entry.kind === 'row' ? (
                                            <TransactionRow
                                                key={entry.transaction.id}
                                                transaction={entry.transaction}
                                                scheduled={
                                                    group.date > todayStr
                                                }
                                                onClick={() =>
                                                    setSelected(
                                                        entry.transaction,
                                                    )
                                                }
                                            />
                                        ) : (
                                            <InvoiceBlock
                                                key={entry.key}
                                                label={entry.label}
                                                items={entry.items}
                                                total={entry.total}
                                                scheduled={
                                                    group.date > todayStr
                                                }
                                                onSelect={setSelected}
                                            />
                                        ),
                                    )}
                                </ul>
                            </section>
                        ))}
                    </div>
                )}

                {transactions.next_page_url && (
                    <div className="mt-6 flex justify-center">
                        <button
                            type="button"
                            onClick={loadMore}
                            disabled={loadingMore}
                            className="rounded-2xl border-2 border-[#D4C5A9] bg-white px-6 py-3 text-sm font-medium text-[#6B4E3D] hover:bg-[#FBF7F1] disabled:opacity-50"
                        >
                            {loadingMore
                                ? 'Carregando…'
                                : `Carregar mais (${list.items.length} de ${transactions.total})`}
                        </button>
                    </div>
                )}

                <ShowTransactionDrawer
                    transaction={selected}
                    onClose={() => setSelected(null)}
                    onEdit={(t) => {
                        setSelected(null);
                        setEditing(t);
                    }}
                />

                <NewTransactionModal
                    isOpen={!!editing}
                    onClose={() => setEditing(null)}
                    categories={categories}
                    accounts={accounts}
                    transaction={editing}
                />

                <TransferModal
                    isOpen={isTransferOpen}
                    onClose={() => setIsTransferOpen(false)}
                    accounts={accounts}
                />

                <NewTransactionModal
                    isOpen={isNewTransactionOpen}
                    onClose={() => setIsNewTransactionOpen(false)}
                    categories={categories}
                    accounts={accounts}
                />
            </div>
        </>
    );
}

/**
 * Transferência: origem → destino, valor neutro. "Desfazer" pede um segundo clique.
 */
function TransferRow({ transfer }: { transfer: Transfer }) {
    const [confirming, setConfirming] = useState(false);

    return (
        <li className="flex min-h-16 items-center gap-3 px-4 py-3 md:gap-4 md:px-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8DCC4] text-[#6B4E3D]">
                <ArrowLeftRight className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                    <p className="line-clamp-2 min-w-0 font-bold break-words text-[#3D2817] md:line-clamp-1">
                        {transfer.description ?? 'Transferência'}
                    </p>
                    <span className="shrink-0 text-sm font-bold whitespace-nowrap text-[#6B4E3D] tabular-nums">
                        {formatCurrency(Number(transfer.amount))}
                    </span>
                </div>
                <p className="mt-1 truncate text-xs text-[#8B7355]">
                    {transfer.from_account?.name ?? '—'} →{' '}
                    {transfer.to_account?.name ?? '—'}
                </p>
            </div>
            {confirming ? (
                <span className="flex gap-1">
                    <button
                        type="button"
                        onClick={() =>
                            router.delete(destroyTransfer.url(transfer.id), {
                                preserveScroll: true,
                            })
                        }
                        className="rounded-lg bg-[#A65D57] px-3 py-2 text-xs font-bold text-white"
                    >
                        Desfazer
                    </button>
                    <button
                        type="button"
                        onClick={() => setConfirming(false)}
                        className="rounded-lg px-3 py-2 text-xs text-[#8B7355] hover:bg-[#F5EFE6]"
                    >
                        Não
                    </button>
                </span>
            ) : (
                <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#8B7355] hover:bg-[#F5EFE6]"
                    aria-label="Desfazer transferência"
                    title="Desfazer"
                >
                    <X className="h-4 w-4" />
                </button>
            )}
        </li>
    );
}

/**
 * Bloco de uma fatura dentro do dia do vencimento ("por pagamento").
 * Fechado mostra o total da fatura; aberto lista as compras.
 */
function InvoiceBlock({
    label,
    items,
    total,
    scheduled,
    onSelect,
}: {
    label: string;
    items: Transaction[];
    total: number;
    scheduled: boolean;
    onSelect: (t: Transaction) => void;
}) {
    const [open, setOpen] = useState(false);

    return (
        <li>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FBF7F1] md:gap-4 md:px-6 md:py-4"
            >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#3D2817] text-[#F5EFE6]">
                    <CreditCard className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                        <span className="line-clamp-2 min-w-0 font-bold break-words text-[#3D2817] md:line-clamp-1">
                            {label}
                        </span>
                        <span className="shrink-0 text-sm font-bold whitespace-nowrap text-[#3D2817] tabular-nums">
                            - {formatCurrency(total)}
                        </span>
                    </span>
                    <span className="mt-1 block text-xs text-[#8B7355]">
                        {items.length}{' '}
                        {items.length === 1 ? 'compra' : 'compras'} ·{' '}
                        {(items[0].invoice ?? items[0].mirrored_from?.invoice)
                            ?.paid_at
                            ? 'paga neste dia'
                            : 'vence neste dia'}{' '}
                        · {open ? 'esconder' : 'ver compras'}
                    </span>
                </span>
                <ChevronDown
                    className={cn(
                        'h-4 w-4 shrink-0 text-[#8B7355] transition-transform',
                        open && 'rotate-180',
                    )}
                />
            </button>
            {open && (
                // Compras separadas pelo dia da compra (a fatura fica no dia do vencimento).
                <div className="border-t border-[#E8DCC4] bg-[#FDFBF7]">
                    {byPurchaseDay(items, (t) => t.date).map((day) => (
                        <section key={day.date}>
                            <div className="flex items-baseline justify-between gap-3 border-b border-[#F0E8D8] bg-[#F7F1E6] px-4 py-1.5 text-xs md:px-6">
                                <h4 className="font-semibold text-[#6B4E3D]">
                                    {dayLabel(day.date)}
                                </h4>
                                <span className="font-medium text-[#8B7355] tabular-nums">
                                    {day.items.length > 1 &&
                                        `${day.items.length} compras · `}
                                    {formatCurrency(
                                        day.items.reduce(
                                            (sum, t) => sum + displayAmount(t),
                                            0,
                                        ),
                                    )}
                                </span>
                            </div>
                            <ul className="divide-y divide-[#F0E8D8]">
                                {day.items.map((t) => (
                                    <TransactionRow
                                        key={t.id}
                                        transaction={t}
                                        scheduled={scheduled}
                                        onClick={() => onSelect(t)}
                                    />
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
        </li>
    );
}

function TransactionRow({
    transaction: t,
    scheduled,
    onClick,
}: {
    transaction: Transaction;
    scheduled: boolean;
    onClick: () => void;
}) {
    const [paying, setPaying] = useState(false);
    const isIncome = t.type === 'income';
    const status = paymentStatus(t);
    const where = t.account?.name
        ? t.destination_account
            ? `${t.account.name} → ${t.destination_account.name}`
            : t.account.name
        : t.paid_by
          ? `Pago por ${t.paid_by.name}`
          : t.mirrored_from?.user
            ? `De ${t.mirrored_from.user.name}`
            : null;

    const canPay = status !== null && status !== 'paid' && canMarkPaid(t);

    function pay() {
        router.post(
            payTransaction.url(t.id),
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setPaying(true),
                onFinish: () => setPaying(false),
            },
        );
    }

    return (
        <li className="flex items-center">
            <button
                type="button"
                onClick={onClick}
                className={cn(
                    'flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5EFE6] md:gap-4 md:px-6',
                    scheduled &&
                        status !== 'overdue' &&
                        'opacity-60 hover:opacity-100',
                )}
            >
                <CategoryIcon
                    category={t.category}
                    className="h-10 w-10 shrink-0 rounded-xl"
                    iconClassName="h-5 w-5"
                />

                <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                        <p className="line-clamp-2 min-w-0 font-bold break-words text-[#3D2817] md:line-clamp-1">
                            {cleanName(t.name)}
                        </p>
                        <span
                            className={cn(
                                'shrink-0 text-sm font-bold whitespace-nowrap tabular-nums',
                                isIncome ? 'text-[#1F5428]' : 'text-[#3D2817]',
                                status === 'overdue' && 'text-[#A65D57]',
                            )}
                        >
                            {isIncome ? '+' : '-'}{' '}
                            {formatCurrency(displayAmount(t))}
                        </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-[#8B7355]">
                        <span>{t.category?.name}</span>
                        {where && (
                            <>
                                <span aria-hidden>·</span>
                                <span>{where}</span>
                            </>
                        )}
                        {status && status !== 'paid' && (
                            <PaymentStatusBadge
                                status={status}
                                isIncome={isIncome}
                            />
                        )}
                        {t.installment_number && t.installment && (
                            <Tag>
                                {t.installment_number}/
                                {t.installment.installments}
                            </Tag>
                        )}
                        {t.recurring && <Tag>Recorrente</Tag>}
                        <TagChips tags={t.tags} />
                        {t.mirrored_from_id && <Tag>Compartilhada</Tag>}
                        {isThirdParty(t) ? (
                            <>
                                <Tag>
                                    Para{' '}
                                    {receivableSplits(t)
                                        .map((s) => s.contact?.name)
                                        .filter(Boolean)
                                        .join(', ')}
                                </Tag>
                                <ReceivableTag
                                    received={isFullyReimbursed(t)}
                                />
                            </>
                        ) : (
                            t.total_amount != null && (
                                <Tag>
                                    Dividido · {formatCurrency(t.total_amount)}
                                </Tag>
                            )
                        )}
                    </div>
                </div>
            </button>

            {canPay && (
                <button
                    type="button"
                    onClick={pay}
                    disabled={paying}
                    aria-label={`Marcar ${cleanName(t.name)} como ${isIncome ? 'recebida' : 'paga'}`}
                    title={
                        isIncome ? 'Marcar como recebida' : 'Marcar como paga'
                    }
                    className={cn(
                        'mr-3 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors disabled:opacity-50 md:mr-4',
                        status === 'overdue'
                            ? 'border-[#A65D57] text-[#A65D57] hover:bg-[#A65D57] hover:text-white'
                            : 'border-[#D4C5A9] text-[#8B7355] hover:border-[#1F5428] hover:bg-[#1F5428] hover:text-white',
                    )}
                >
                    <Check className="h-4 w-4" />
                </button>
            )}
        </li>
    );
}

function SummaryCard({
    label,
    value,
    tone,
    highlight = false,
    hint,
}: {
    label: string;
    value: number;
    tone: 'income' | 'expense' | 'muted';
    highlight?: boolean;
    hint?: string;
}) {
    return (
        <div
            className={cn(
                'h-full rounded-2xl border bg-white px-4 py-3 shadow-sm',
                highlight
                    ? 'border-[#A65D57] bg-[#FDF3F2]'
                    : 'border-[#E8DCC4]',
            )}
        >
            <p className="text-xs font-bold tracking-wider text-[#8B7355] uppercase">
                {label}
            </p>
            <p
                className={cn(
                    'text-lg font-bold',
                    tone === 'income' && 'text-[#1F5428]',
                    tone === 'expense' && 'text-[#A65D57]',
                    tone === 'muted' && 'text-[#6B4E3D]',
                )}
            >
                {formatCurrency(value)}
            </p>
            {hint && <p className="text-[11px] text-[#8B7355]">{hint}</p>}
        </div>
    );
}

/**
 * Recorrência prevista: ainda não foi lançada (é lançada no dia). Aparece para o mês não parecer
 * mais leve do que é; repete o último valor. Clicar lança agora (pendente) para editar antes do dia.
 */
function ProjectedRow({
    projected,
    launching,
    onLaunch,
}: {
    projected: ProjectedTransaction;
    launching: boolean;
    onLaunch: () => void;
}) {
    const isCard = projected.account?.type === 'credit';
    // Dividida por outra pessoa: só quem criou altera os valores.
    const editable = !projected.shared;

    return (
        <li className="border-l-2 border-dashed border-[#D4C5A9]">
            <button
                type="button"
                onClick={onLaunch}
                disabled={!editable || launching}
                title={
                    editable
                        ? 'Lançar agora para editar'
                        : 'Dividida com você: só quem criou pode alterar'
                }
                className={cn(
                    'flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left opacity-70 md:gap-4 md:px-6',
                    editable
                        ? 'cursor-pointer hover:bg-[#FBF7F1] hover:opacity-100'
                        : 'cursor-default',
                    launching && 'animate-pulse',
                )}
            >
                <CategoryIcon
                    category={projected.category}
                    className="h-10 w-10 shrink-0 rounded-xl"
                    iconClassName="h-5 w-5"
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                        <p className="line-clamp-2 min-w-0 font-bold break-words text-[#3D2817] md:line-clamp-1">
                            {projected.name}
                        </p>
                        <span
                            className={cn(
                                'shrink-0 text-sm font-bold whitespace-nowrap tabular-nums',
                                projected.type === 'income'
                                    ? 'text-[#1F5428]'
                                    : 'text-[#3D2817]',
                            )}
                        >
                            {projected.type === 'income' ? '+ ' : '- '}
                            {formatCurrency(projected.amount)}
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-[#8B7355]">
                        {projected.category?.name ?? 'Sem categoria'}
                        {projected.account && ` · ${projected.account.name}`}
                        {projected.paid_by &&
                            ` · Pago por ${projected.paid_by}`}
                        {projected.shared && ' · dividida com você'}
                        {isCard &&
                            ` · compra em ${projected.date.slice(8, 10)}/${projected.date.slice(5, 7)}`}{' '}
                        <span className="ml-1 rounded-full bg-[#F5EFE6] px-1.5 py-0.5 text-[10px] font-bold text-[#8B7355] uppercase">
                            {launching ? 'Lançando…' : 'Prevista · recorrente'}
                        </span>
                    </p>
                </div>
            </button>
        </li>
    );
}

/** Lista carregando (primeira vez num mês/filtro sem nada na tela). */
function ListSkeleton() {
    return (
        <div
            aria-busy="true"
            aria-label="Carregando transações"
            className="space-y-3"
        >
            {[0, 1, 2, 3].map((i) => (
                <div
                    key={i}
                    className="flex animate-pulse items-center gap-3 rounded-2xl border border-[#E8DCC4] bg-white px-4 py-4"
                >
                    <span className="h-10 w-10 shrink-0 rounded-xl bg-[#EFE6D6]" />
                    <span className="flex-1 space-y-2">
                        <span className="block h-3 w-2/3 rounded bg-[#EFE6D6]" />
                        <span className="block h-2.5 w-1/3 rounded bg-[#F3ECE0]" />
                    </span>
                    <span className="h-3 w-16 rounded bg-[#EFE6D6]" />
                </div>
            ))}
        </div>
    );
}

/** Compra para outra pessoa: ainda a receber ou já devolvida. */
function ReceivableTag({ received }: { received: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase',
                received
                    ? 'bg-[#E3F1E6] text-[#1F5428]'
                    : 'bg-[#FCE7E7] text-[#A65D57]',
            )}
        >
            {received ? 'Recebido' : 'A receber'}
        </span>
    );
}

function Tag({ children }: { children: ReactNode }) {
    return (
        <span className="inline-flex items-center rounded-md bg-[#E8DCC4] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#6B4E3D] uppercase">
            {children}
        </span>
    );
}

function Chip({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn(
                'shrink-0 rounded-2xl border px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                active
                    ? 'border-[#3D2817] bg-[#3D2817] text-[#F5EFE6]'
                    : 'border-[#E8DCC4] bg-white text-[#3D2817] hover:bg-[#FBF7F1]',
            )}
        >
            {children}
        </button>
    );
}

interface FilterPillProps {
    label: string;
    active: boolean;
    allLabel: string;
    options: Array<{ value: string; label: string }>;
    onSelect: (value?: string) => void;
}

function FilterPill({
    label,
    active,
    allLabel,
    options,
    onSelect,
}: FilterPillProps) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className={cn(
                        'flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                        active
                            ? 'border-[#3D2817] bg-[#3D2817] text-[#F5EFE6]'
                            : 'border-[#E8DCC4] bg-white text-[#3D2817] hover:bg-[#FBF7F1]',
                    )}
                >
                    <span>{label}</span>
                    <ChevronDown
                        className={cn(
                            'h-4 w-4',
                            active ? 'text-[#F5EFE6]' : 'text-[#8B7355]',
                        )}
                    />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                className="max-h-80 overflow-y-auto rounded-xl"
            >
                <DropdownMenuItem
                    onSelect={() => onSelect(undefined)}
                    className="cursor-pointer"
                >
                    {allLabel}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {options.map((o) => (
                    <DropdownMenuItem
                        key={o.value}
                        onSelect={() => onSelect(o.value)}
                        className="cursor-pointer"
                    >
                        {o.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
