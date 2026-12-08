import { useForm } from '@inertiajs/react';
import { ArrowDown } from 'lucide-react';
import { useEffect } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatCurrency, today } from '@/lib/format';
import { store } from '@/routes/transfers';
import { canMoveMoney, canTransfer } from '@/types/phamani';
import type { Account } from '@/types/phamani';
import {
    FieldError,
    FormErrors,
    invalidClass,
    scrollToFirstError,
} from '@/components/phamani/form/field-error';
import { cn } from '@/lib/utils';

interface TransferModalProps {
    isOpen: boolean;
    onClose: () => void;
    accounts: Account[];
    /** Pré-seleção (ex.: "Guardar" num cofre já vem com o destino). */
    defaultFrom?: string;
    defaultTo?: string;
    title?: string;
}

const inputClass =
    'w-full rounded-xl border-2 border-[#E8DCC4] bg-white px-3 py-2.5 text-base text-[#3D2817] focus:border-[#6B4E3D] focus:outline-none sm:text-sm';

/**
 * Transferir entre contas suas. Sai de uma, entra na outra, na hora;
 * não conta como receita nem despesa.
 */
export function TransferModal({
    isOpen,
    onClose,
    accounts,
    defaultFrom,
    defaultTo,
    title = 'Transferir entre contas',
}: TransferModalProps) {
    const moneyAccounts = accounts.filter(canTransfer);

    const form = useForm({
        from_account_id: '',
        to_account_id: '',
        amount: '',
        date: today(),
        description: '',
    });

    useEffect(() => {
        if (!isOpen) return;
        const from =
            defaultFrom ??
            moneyAccounts.find(canMoveMoney)?.id ??
            moneyAccounts[0]?.id ??
            '';
        const to =
            defaultTo ?? moneyAccounts.find((a) => a.id !== from)?.id ?? '';
        form.setData({
            from_account_id: from,
            to_account_id: to,
            amount: '',
            date: today(),
            description: '',
        });
        form.clearErrors();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, defaultFrom, defaultTo]);

    const from = moneyAccounts.find((a) => a.id === form.data.from_account_id);
    const amount = Number(form.data.amount.replace(',', '.')) || 0;

    function submit() {
        form.clearErrors();
        const local: Partial<Record<keyof typeof form.data, string>> = {};
        if (amount <= 0) local.amount = 'Informe um valor maior que zero.';
        if (!form.data.to_account_id) {
            local.to_account_id = 'Escolha para qual conta vai.';
        } else if (form.data.to_account_id === form.data.from_account_id) {
            local.to_account_id = 'Escolha contas diferentes.';
        }
        if (Object.keys(local).length > 0) {
            form.setError(local);
            scrollToFirstError();

            return;
        }

        form.transform((data) => ({
            ...data,
            amount: Number(data.amount.replace(',', '.')),
        }));
        form.post(store.url(), {
            preserveScroll: true,
            onSuccess: () => onClose(),
            onError: () => scrollToFirstError(),
        });
    }

    function swap() {
        form.setData({
            ...form.data,
            from_account_id: form.data.to_account_id,
            to_account_id: form.data.from_account_id,
        });
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-md rounded-3xl border-[#E8DCC4] bg-[#F5EFE6]">
                <DialogHeader>
                    <DialogTitle className="text-2xl text-[#3D2817]">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="text-[#8B7355]">
                        O dinheiro muda de conta; não conta como receita nem
                        despesa.
                    </DialogDescription>
                </DialogHeader>

                {moneyAccounts.length < 2 ? (
                    <p className="text-sm text-[#6B4E3D]">
                        Você precisa de pelo menos duas contas (fora cartões e
                        vales) para transferir.
                    </p>
                ) : (
                    <div className="space-y-3">
                        <div>
                            <label
                                htmlFor="transfer-from"
                                className="mb-1 ml-1 block text-xs text-[#6B4E3D]"
                            >
                                Sai de
                            </label>
                            <select
                                id="transfer-from"
                                value={form.data.from_account_id}
                                onChange={(e) =>
                                    form.setData(
                                        'from_account_id',
                                        e.target.value,
                                    )
                                }
                                aria-invalid={
                                    !!form.errors.from_account_id || undefined
                                }
                                className={cn(
                                    inputClass,
                                    invalidClass(form.errors.from_account_id),
                                )}
                            >
                                {moneyAccounts.map((a) => (
                                    <option key={a.id} value={a.id}>
                                        {a.name} ·{' '}
                                        {formatCurrency(Number(a.balance))}
                                    </option>
                                ))}
                            </select>
                            <FieldError message={form.errors.from_account_id} />
                        </div>

                        <div className="flex justify-center">
                            <button
                                type="button"
                                onClick={swap}
                                className="rounded-full border border-[#E8DCC4] bg-white p-2 text-[#6B4E3D] hover:bg-[#FBF7F1]"
                                aria-label="Inverter contas"
                                title="Inverter"
                            >
                                <ArrowDown className="h-4 w-4" />
                            </button>
                        </div>

                        <div>
                            <label
                                htmlFor="transfer-to"
                                className="mb-1 ml-1 block text-xs text-[#6B4E3D]"
                            >
                                Entra em
                            </label>
                            <select
                                id="transfer-to"
                                value={form.data.to_account_id}
                                onChange={(e) =>
                                    form.setData(
                                        'to_account_id',
                                        e.target.value,
                                    )
                                }
                                aria-invalid={
                                    !!form.errors.to_account_id || undefined
                                }
                                className={cn(
                                    inputClass,
                                    invalidClass(form.errors.to_account_id),
                                )}
                            >
                                {moneyAccounts.map((a) => (
                                    <option
                                        key={a.id}
                                        value={a.id}
                                        disabled={
                                            a.id === form.data.from_account_id
                                        }
                                    >
                                        {a.name} ·{' '}
                                        {formatCurrency(Number(a.balance))}
                                    </option>
                                ))}
                            </select>
                            <FieldError message={form.errors.to_account_id} />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label
                                    htmlFor="transfer-amount"
                                    className="mb-1 ml-1 block text-xs text-[#6B4E3D]"
                                >
                                    Valor
                                </label>
                                <input
                                    id="transfer-amount"
                                    inputMode="decimal"
                                    placeholder="0,00"
                                    value={form.data.amount}
                                    onChange={(e) =>
                                        form.setData(
                                            'amount',
                                            e.target.value.replace(
                                                /[^\d,.]/g,
                                                '',
                                            ),
                                        )
                                    }
                                    aria-invalid={
                                        !!form.errors.amount || undefined
                                    }
                                    className={cn(
                                        inputClass,
                                        invalidClass(form.errors.amount),
                                    )}
                                />
                                <FieldError message={form.errors.amount} />
                            </div>
                            <div>
                                <label
                                    htmlFor="transfer-date"
                                    className="mb-1 ml-1 block text-xs text-[#6B4E3D]"
                                >
                                    Em
                                </label>
                                <input
                                    id="transfer-date"
                                    type="date"
                                    max={today()}
                                    value={form.data.date}
                                    onChange={(e) =>
                                        form.setData('date', e.target.value)
                                    }
                                    aria-invalid={
                                        !!form.errors.date || undefined
                                    }
                                    className={cn(
                                        inputClass,
                                        invalidClass(form.errors.date),
                                    )}
                                />
                                <FieldError message={form.errors.date} />
                            </div>
                        </div>

                        <div>
                            <label
                                htmlFor="transfer-description"
                                className="mb-1 ml-1 block text-xs text-[#6B4E3D]"
                            >
                                Descrição (opcional)
                            </label>
                            <input
                                id="transfer-description"
                                value={form.data.description}
                                maxLength={120}
                                onChange={(e) =>
                                    form.setData('description', e.target.value)
                                }
                                placeholder="Ex.: saque, reserva"
                                className={inputClass}
                            />
                        </div>

                        {from && amount > Number(from.balance) && (
                            <p className="text-xs text-[#8A6100]">
                                Fica negativo em {from.name}:{' '}
                                {formatCurrency(Number(from.balance) - amount)}.
                            </p>
                        )}

                        <FormErrors
                            errors={form.errors}
                            shown={[
                                'from_account_id',
                                'to_account_id',
                                'amount',
                                'date',
                            ]}
                        />

                        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-xl px-4 py-3 text-sm font-semibold text-[#6B4E3D] hover:bg-[#E8DCC4] sm:py-2"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={submit}
                                disabled={form.processing}
                                className="rounded-xl bg-[#3D2817] px-4 py-3 text-sm font-bold text-[#F5EFE6] hover:bg-[#6B4E3D] disabled:opacity-40 sm:py-2"
                            >
                                Transferir{' '}
                                {amount > 0 && formatCurrency(amount)}
                            </button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
