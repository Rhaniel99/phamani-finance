import { Link } from '@inertiajs/react';
import { CreditCard, Plus, Vault, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
    ReserveModal,
    ReserveProgress,
} from '@/components/phamani/modal/reserve-modal';
import { TransferModal } from '@/components/phamani/modal/transfer-modal';
import { formatCurrency, formatDate } from '@/lib/format';
import { show as accountShow } from '@/routes/accounts';
import { show as cardShow } from '@/routes/cards';
import {
    ACCOUNT_TYPE_LABELS,
    canMoveMoney,
    isCreditCard,
    isReserve,
} from '@/types/phamani';
import type { Account } from '@/types/phamani';

interface AccountsListProps {
    accounts: Account[];
    /** Abre a edição de uma conta (ex.: meta do cofre). */
    onEdit?: (account: Account) => void;
    /** Abre a criação de conta já como cofre. */
    onCreateReserve?: () => void;
    onViewAll?: () => void;
    limit?: number;
}

export function AccountsList({
    accounts,
    onViewAll,
    onEdit,
    onCreateReserve,
    limit = 2,
}: AccountsListProps) {
    const visible = accounts
        .filter((a) => !isCreditCard(a) && !isReserve(a))
        .sort((a, b) => Number(b.balance) - Number(a.balance))
        .slice(0, limit);
    const cards = accounts.filter(isCreditCard);
    const reserves = accounts.filter(isReserve);

    const [openReserveId, setOpenReserveId] = useState<string | null>(null);
    const openReserve = reserves.find((r) => r.id === openReserveId) ?? null;
    const [transfer, setTransfer] = useState<{
        from?: string;
        to?: string;
        title: string;
    } | null>(null);
    const firstMoney = accounts.find(canMoveMoney)?.id;

    return (
        <div className="space-y-6">
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#3D2817]">Contas</h3>
                    {onViewAll && accounts.length > 0 && (
                        <button
                            type="button"
                            onClick={onViewAll}
                            className="text-sm text-[#6B4F3A] hover:underline"
                        >
                            Ver todas
                        </button>
                    )}
                </div>

                <div className="space-y-3">
                    {visible.map((account) => (
                        <Link
                            key={account.id}
                            href={accountShow.url(account.id)}
                            className="block"
                            title="Ver extrato da conta"
                        >
                            <motion.div
                                whileHover={{ scale: 1.01 }}
                                className="flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#3D2817] to-[#6B4F3A] p-4 text-[#F5EFE6] shadow-lg"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                                        <Wallet className="h-5 w-5 opacity-90" />
                                    </div>
                                    <div>
                                        <p className="text-sm font-bold">
                                            {account.name}
                                        </p>
                                        <p className="text-xs opacity-70">
                                            {ACCOUNT_TYPE_LABELS[account.type]}
                                        </p>
                                    </div>
                                </div>

                                <div className="text-right">
                                    <p className="text-[10px] uppercase opacity-60">
                                        Saldo
                                    </p>
                                    <p className="text-sm font-bold">
                                        {formatCurrency(account.balance)}
                                    </p>
                                </div>
                            </motion.div>
                        </Link>
                    ))}
                </div>
            </div>

            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#3D2817]">Cofres</h3>
                    {onCreateReserve && (
                        <button
                            type="button"
                            onClick={onCreateReserve}
                            className="flex items-center gap-1 text-sm text-[#6B4F3A] hover:underline"
                        >
                            <Plus className="h-4 w-4" /> Novo
                        </button>
                    )}
                </div>

                {reserves.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-[#D4C5A9] p-4 text-sm text-[#8B7355]">
                        Guarde dinheiro separado: reserva de emergência, viagem,
                        um objetivo.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {reserves.map((reserve) => (
                            <motion.button
                                key={reserve.id}
                                type="button"
                                whileHover={{ scale: 1.01 }}
                                onClick={() => setOpenReserveId(reserve.id)}
                                className="block w-full rounded-2xl border border-[#E8DCC4] bg-white p-4 text-left shadow-sm"
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8DCC4] text-[#6B4E3D]">
                                            <Vault className="h-5 w-5" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-[#3D2817]">
                                                {reserve.name}
                                            </p>
                                            <p className="text-xs text-[#8B7355]">
                                                {reserve.reserve?.goal != null
                                                    ? `${reserve.reserve.percent}% de ${formatCurrency(reserve.reserve.goal)}`
                                                    : 'Sem meta'}
                                            </p>
                                        </div>
                                    </div>
                                    <p className="shrink-0 text-sm font-bold text-[#3D2817]">
                                        {formatCurrency(
                                            Number(reserve.balance),
                                        )}
                                    </p>
                                </div>
                                {reserve.reserve?.goal != null && (
                                    <ReserveProgress
                                        percent={reserve.reserve.percent ?? 0}
                                        reached={reserve.reserve.reached}
                                        className="mt-3"
                                    />
                                )}
                            </motion.button>
                        ))}
                    </div>
                )}
            </div>

            <ReserveModal
                reserve={openReserve}
                accounts={accounts}
                onClose={() => setOpenReserveId(null)}
                onSave={(r) => {
                    setOpenReserveId(null);
                    setTransfer({
                        from: r.reserve?.auto?.from_account_id ?? firstMoney,
                        to: r.id,
                        title: `Guardar em ${r.name}`,
                    });
                }}
                onWithdraw={(r) => {
                    setOpenReserveId(null);
                    setTransfer({
                        from: r.id,
                        to: firstMoney,
                        title: `Resgatar de ${r.name}`,
                    });
                }}
                onEdit={(r) => {
                    setOpenReserveId(null);
                    onEdit?.(r);
                }}
            />

            <TransferModal
                isOpen={transfer !== null}
                onClose={() => setTransfer(null)}
                accounts={accounts}
                defaultFrom={transfer?.from}
                defaultTo={transfer?.to}
                title={transfer?.title}
            />

            {cards.length > 0 && (
                <div className="space-y-4">
                    <h3 className="font-bold text-[#3D2817]">Cartões</h3>
                    <div className="space-y-3">
                        {cards.map((card) => (
                            <CardItem key={card.id} card={card} />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

export function CardItem({ card }: { card: Account }) {
    const summary = card.card;
    const limit = summary?.limit ?? null;
    const usedPct =
        limit && limit > 0
            ? Math.min(100, Math.max(0, (summary!.used / limit) * 100))
            : 0;
    const invoice = summary?.current_invoice;

    return (
        <Link href={cardShow(card.id)} prefetch className="block">
            <motion.div
                whileHover={{ scale: 1.01 }}
                className="rounded-2xl border-2 border-[#3D2817] bg-[#F5EFE6] p-4 text-[#3D2817] shadow-md"
            >
                <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3D2817] text-[#F5EFE6]">
                            <CreditCard className="h-5 w-5" />
                        </div>
                        <div>
                            <p className="text-sm font-bold">{card.name}</p>
                            <p className="text-xs text-[#8B7355]">
                                {invoice
                                    ? `Fatura ${formatCurrency(invoice.total)} · vence ${formatDate(invoice.due_date)}`
                                    : 'Configure fechamento e vencimento'}
                            </p>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className="text-[10px] text-[#8B7355] uppercase">
                            Disponível
                        </p>
                        <p className="text-sm font-bold">
                            {summary?.available != null
                                ? formatCurrency(summary.available)
                                : '—'}
                        </p>
                    </div>
                </div>

                {limit != null && limit > 0 && (
                    <div
                        className="h-2 overflow-hidden rounded-full bg-[#E8DCC4]"
                        role="progressbar"
                        aria-label="Limite usado"
                        aria-valuenow={Math.round(usedPct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                    >
                        <div
                            className={`h-full rounded-full ${usedPct > 85 ? 'bg-[#A65D57]' : 'bg-[#6B4E3D]'}`}
                            style={{ width: `${usedPct}%` }}
                        />
                    </div>
                )}
            </motion.div>
        </Link>
    );
}
