import { Link, router } from '@inertiajs/react';
import {
    ArrowDownToLine,
    ArrowUpFromLine,
    CalendarClock,
    History,
    Pencil,
    TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { show as accountShow } from '@/routes/accounts';
import { balance as updateBalance } from '@/routes/reserves';
import type { Account } from '@/types/phamani';
import { FieldError } from '@/components/phamani/form/field-error';

interface ReserveModalProps {
    reserve: Account | null;
    accounts: Account[];
    onClose: () => void;
    onSave: (reserve: Account) => void;
    onWithdraw: (reserve: Account) => void;
    onEdit: (reserve: Account) => void;
}

export function ReserveProgress({
    percent,
    reached,
    className,
}: {
    percent: number;
    reached: boolean;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'h-2 overflow-hidden rounded-full bg-[#E8DCC4]',
                className,
            )}
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <div
                className={cn(
                    'h-full rounded-full transition-all',
                    reached ? 'bg-[#1F5428]' : 'bg-[#3D2817]',
                )}
                style={{ width: `${percent}%` }}
            />
        </div>
    );
}

/**
 * Detalhe do cofre: progresso da meta, quanto falta por mês, o "guardar todo mês"
 * e as ações (guardar, resgatar, atualizar saldo com rendimento, editar).
 */
export function ReserveModal({
    reserve,
    accounts,
    onClose,
    onSave,
    onWithdraw,
    onEdit,
}: ReserveModalProps) {
    const [newBalance, setNewBalance] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        setNewBalance('');
        setError(null);
    }, [reserve?.id]);

    if (!reserve) return null;

    const s = reserve.reserve;
    const from = accounts.find((a) => a.id === s?.auto?.from_account_id);
    const parsed = Number(
        newBalance.includes(',')
            ? newBalance.replace(/\./g, '').replace(',', '.')
            : newBalance,
    );

    function submitBalance() {
        if (!reserve) return;
        router.post(
            updateBalance.url(reserve.id),
            { balance: parsed },
            {
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
                onError: (e) =>
                    setError(
                        e.balance ??
                            Object.values(e)[0] ??
                            'Não foi possível salvar. Tente de novo.',
                    ),
                onSuccess: () => setNewBalance(''),
            },
        );
    }

    return (
        <Dialog open={!!reserve} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-md rounded-3xl border-[#E8DCC4] bg-[#F5EFE6]">
                <DialogHeader>
                    <DialogTitle className="text-2xl text-[#3D2817]">
                        {reserve.name}
                    </DialogTitle>
                    <DialogDescription className="text-[#8B7355]">
                        Cofre · fora do saldo disponível
                    </DialogDescription>
                </DialogHeader>

                <div className="rounded-2xl border border-[#E8DCC4] bg-white p-4">
                    <p className="text-xs text-[#8B7355] uppercase">Guardado</p>
                    <p className="text-3xl font-bold text-[#3D2817]">
                        {formatCurrency(Number(reserve.balance))}
                    </p>

                    {s?.goal != null && (
                        <>
                            <ReserveProgress
                                percent={s.percent ?? 0}
                                reached={s.reached}
                                className="mt-3"
                            />
                            <p className="mt-2 text-sm text-[#6B4E3D]">
                                {s.reached ? (
                                    <strong className="text-[#1F5428]">
                                        Meta de {formatCurrency(s.goal)}{' '}
                                        alcançada!
                                    </strong>
                                ) : (
                                    <>
                                        {s.percent}% de {formatCurrency(s.goal)}{' '}
                                        · faltam{' '}
                                        <strong>
                                            {formatCurrency(s.remaining ?? 0)}
                                        </strong>
                                    </>
                                )}
                            </p>
                            {!s.reached && s.monthly_needed != null && (
                                <p className="text-xs text-[#8B7355]">
                                    Até {formatDate(s.goal_date!)}: cerca de{' '}
                                    {formatCurrency(s.monthly_needed)}/mês (
                                    {s.months_left}{' '}
                                    {s.months_left === 1 ? 'mês' : 'meses'})
                                </p>
                            )}
                        </>
                    )}
                </div>

                {s?.auto && (
                    <div className="flex items-start gap-2 rounded-2xl bg-[#E8DCC4]/60 p-3 text-sm text-[#3D2817]">
                        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[#6B4E3D]" />
                        <div>
                            Guarda {formatCurrency(s.auto.amount)} todo mês, no{' '}
                            {s.auto.day}
                            {s.auto.business_day ? 'º dia útil' : 'º dia'}
                            {from ? `, saindo de ${from.name}` : ''}.
                            {s.auto.next_date && (
                                <span className="block text-xs text-[#8B7355]">
                                    Próxima: {formatDate(s.auto.next_date)}
                                </span>
                            )}
                            {s.auto.on_track === false && (
                                <span className="block text-xs text-[#A65D57]">
                                    Nesse ritmo não chega na meta até a data
                                    (precisa de{' '}
                                    {formatCurrency(s.monthly_needed ?? 0)}
                                    /mês).
                                </span>
                            )}
                            {!from && (
                                <span className="block text-xs text-[#A65D57]">
                                    A conta de origem foi excluída: edite o
                                    cofre para escolher outra.
                                </span>
                            )}
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={() => onSave(reserve)}
                        className="flex items-center justify-center gap-2 rounded-xl bg-[#3D2817] px-4 py-3 text-sm font-bold text-[#F5EFE6] hover:bg-[#6B4E3D]"
                    >
                        <ArrowDownToLine className="h-4 w-4" /> Guardar
                    </button>
                    <button
                        type="button"
                        onClick={() => onWithdraw(reserve)}
                        disabled={Number(reserve.balance) <= 0}
                        className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#3D2817] px-4 py-3 text-sm font-bold text-[#3D2817] hover:bg-[#E8DCC4] disabled:opacity-40"
                    >
                        <ArrowUpFromLine className="h-4 w-4" /> Resgatar
                    </button>
                </div>

                <div className="rounded-2xl border border-[#E8DCC4] bg-white p-3">
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#3D2817]">
                        <TrendingUp className="h-4 w-4" /> Rendeu? Atualize o
                        saldo
                    </p>
                    <div className="flex gap-2">
                        <input
                            inputMode="decimal"
                            placeholder={`Saldo no banco (hoje ${formatCurrency(Number(reserve.balance))})`}
                            value={newBalance}
                            onChange={(e) => {
                                setNewBalance(
                                    e.target.value.replace(/[^\d,.]/g, ''),
                                );
                                setError(null);
                            }}
                            className="min-w-0 flex-1 rounded-xl border-2 border-[#E8DCC4] px-3 py-2 text-sm text-[#3D2817] focus:border-[#6B4E3D] focus:outline-none"
                        />
                        <button
                            type="button"
                            onClick={submitBalance}
                            disabled={
                                processing ||
                                newBalance.trim() === '' ||
                                !(parsed >= 0)
                            }
                            className="rounded-xl bg-[#E8DCC4] px-3 py-2 text-sm font-bold text-[#3D2817] hover:bg-[#D4C5A9] disabled:opacity-40"
                        >
                            Atualizar
                        </button>
                    </div>
                    <p className="mt-1 text-xs text-[#8B7355]">
                        A diferença entra como receita em “Rendimentos”.
                    </p>
                    <FieldError message={error} />
                </div>

                <Link
                    href={accountShow.url(reserve.id)}
                    className="flex items-center justify-center gap-2 text-sm font-bold text-[#6B4E3D] hover:underline"
                >
                    <History className="h-4 w-4" /> Ver extrato do cofre
                </Link>

                <button
                    type="button"
                    onClick={() => onEdit(reserve)}
                    className="flex items-center justify-center gap-2 text-sm font-bold text-[#6B4E3D] hover:underline"
                >
                    <Pencil className="h-4 w-4" /> Editar meta e guardar todo
                    mês
                </button>
            </DialogContent>
        </Dialog>
    );
}
