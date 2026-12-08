import { LifeBuoy, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { formatCurrency, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import { emergency } from '@/routes/reserves';
import type { Account, CreateAccount } from '@/types/phamani';
import {
    FieldError,
    invalidClass,
} from '@/components/phamani/form/field-error';

const inputClass =
    'w-full rounded-xl border-2 border-[#E8DCC4] bg-white px-4 py-3 text-[#3D2817] placeholder:text-[#D4C5A9] focus:border-[#6B4E3D] focus:outline-none';

interface ReserveFieldsProps {
    data: CreateAccount;
    setData: <K extends keyof CreateAccount>(
        key: K,
        value: CreateAccount[K],
    ) => void;
    errors: Partial<Record<string, string>>;
    /** Contas de onde pode sair o "guardar todo mês". */
    moneyAccounts: Account[];
}

/**
 * Campos do cofre: meta (valor e data, opcionais), sugestão de reserva de emergência
 * e "guardar todo mês".
 */
export function ReserveFields({
    data,
    setData,
    errors,
    moneyAccounts,
}: ReserveFieldsProps) {
    const [suggesting, setSuggesting] = useState(false);
    const [hint, setHint] = useState<string | null>(null);

    async function suggest() {
        setSuggesting(true);
        setHint(null);
        try {
            const r = await fetch(emergency.url(), {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            const s: {
                monthly_average: number;
                months: number;
                suggestion: number;
            } = await r.json();

            if (s.suggestion > 0) {
                setData('goal_amount', String(s.suggestion));
                setHint(
                    `Suas despesas dos últimos 3 meses dão em média ${formatCurrency(s.monthly_average)}/mês; ${s.months} meses ≈ ${formatCurrency(s.suggestion)}.`,
                );
            } else {
                setHint(
                    'Ainda não há despesas suficientes nos últimos 3 meses para sugerir.',
                );
            }
        } catch {
            setHint('Não consegui calcular agora.');
        } finally {
            setSuggesting(false);
        }
    }

    return (
        <div className="space-y-5 rounded-2xl border border-[#E8DCC4] bg-[#FBF7F1] p-4">
            <p className="text-xs text-[#8B7355]">
                O cofre fica fora do saldo disponível. O dinheiro entra e sai
                por transferência (Guardar / Resgatar).
            </p>

            <div className="space-y-2">
                <Label
                    htmlFor="goal_amount"
                    className="font-serif text-[#6B4E3D]"
                >
                    Meta (opcional)
                </Label>
                <div className="grid grid-cols-2 gap-3">
                    <input
                        id="goal_amount"
                        inputMode="decimal"
                        placeholder="R$ 10.000"
                        value={data.goal_amount}
                        onChange={(e) =>
                            setData(
                                'goal_amount',
                                e.target.value.replace(/[^\d,.]/g, ''),
                            )
                        }
                        className={inputClass}
                    />
                    <input
                        id="goal_date"
                        type="date"
                        min={today()}
                        value={data.goal_date}
                        onChange={(e) => setData('goal_date', e.target.value)}
                        className={inputClass}
                        aria-label="Até quando"
                    />
                </div>
                <FieldError message={errors.goal_amount ?? errors.goal_date} />
                <button
                    type="button"
                    onClick={suggest}
                    disabled={suggesting}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6B4E3D] hover:underline disabled:opacity-50"
                >
                    {suggesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                        <LifeBuoy className="h-3.5 w-3.5" />
                    )}
                    Sugerir reserva de emergência (6 meses de despesas)
                </button>
                {hint && <p className="text-xs text-[#8B7355]">{hint}</p>}
            </div>

            <div className="space-y-3">
                <label className="flex items-center gap-2 font-serif text-[#6B4E3D]">
                    <input
                        type="checkbox"
                        checked={data.auto_enabled}
                        onChange={(e) =>
                            setData('auto_enabled', e.target.checked)
                        }
                        className="h-4 w-4 accent-[#3D2817]"
                    />
                    Guardar todo mês
                </label>

                {data.auto_enabled && (
                    <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <input
                                    inputMode="decimal"
                                    placeholder="R$ 300"
                                    value={data.auto_amount}
                                    onChange={(e) =>
                                        setData(
                                            'auto_amount',
                                            e.target.value.replace(
                                                /[^\d,.]/g,
                                                '',
                                            ),
                                        )
                                    }
                                    aria-invalid={
                                        !!errors.auto_amount || undefined
                                    }
                                    className={cn(
                                        inputClass,
                                        invalidClass(errors.auto_amount),
                                    )}
                                    aria-label="Valor por mês"
                                />
                                <FieldError message={errors.auto_amount} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number"
                                        min={1}
                                        max={data.auto_business_day ? 22 : 31}
                                        value={data.auto_day}
                                        onChange={(e) =>
                                            setData(
                                                'auto_day',
                                                e.target.value === ''
                                                    ? ''
                                                    : Number(e.target.value),
                                            )
                                        }
                                        className={cn(inputClass, 'w-20')}
                                        aria-label="Dia"
                                    />
                                    <select
                                        value={
                                            data.auto_business_day
                                                ? 'business'
                                                : 'day'
                                        }
                                        onChange={(e) =>
                                            setData(
                                                'auto_business_day',
                                                e.target.value === 'business',
                                            )
                                        }
                                        className="min-w-0 flex-1 rounded-xl border-2 border-[#E8DCC4] bg-white px-2 py-3 text-sm text-[#3D2817]"
                                        aria-label="Tipo de dia"
                                    >
                                        <option value="business">
                                            º dia útil
                                        </option>
                                        <option value="day">dia do mês</option>
                                    </select>
                                </div>
                                <FieldError message={errors.auto_day} />
                            </div>
                        </div>

                        <div>
                            <select
                                value={data.auto_from_account_id}
                                onChange={(e) =>
                                    setData(
                                        'auto_from_account_id',
                                        e.target.value,
                                    )
                                }
                                aria-invalid={
                                    !!errors.auto_from_account_id || undefined
                                }
                                className={cn(
                                    inputClass,
                                    invalidClass(errors.auto_from_account_id),
                                )}
                                aria-label="Sai de"
                            >
                                <option value="">Sai de qual conta?</option>
                                {moneyAccounts.map((a) => (
                                    <option key={a.id} value={a.id}>
                                        {a.name}
                                    </option>
                                ))}
                            </select>
                            <FieldError message={errors.auto_from_account_id} />
                        </div>

                        <p className="text-xs text-[#8B7355]">
                            A transferência é feita sozinha no dia. Se o dia
                            deste mês já passou, começa no mês que vem.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
