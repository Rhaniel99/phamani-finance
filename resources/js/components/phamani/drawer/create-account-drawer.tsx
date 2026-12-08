import {
    Banknote,
    CreditCard,
    Trash2,
    Utensils,
    Vault,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import type { ElementType } from 'react';
import { Form } from '@/components/form';
import { DrawerShell } from '@/components/phamani/drawer/drawer-shell';
import { ReserveFields } from '@/components/phamani/drawer/reserve-fields';
import { DeleteAccountModal } from '@/components/phamani/modal/delete-account-modal';
import { Label } from '@/components/ui/label';
import { useAccountsForm } from '@/hooks/use-accounts-form';
import { cn } from '@/lib/utils';
import { canMoveMoney } from '@/types/phamani';
import type { Account, CreateAccount } from '@/types/phamani';
import {
    FieldError,
    FormErrors,
    invalidClass,
} from '@/components/phamani/form/field-error';

interface CreateAccountDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    /** Contas do usuário, para escolher de onde sai o pagamento da fatura. */
    accounts?: Account[];
    /** Quando informado, edita esta conta/cartão. */
    account?: Account | null;
    /** Tipo já escolhido ao criar (ex.: "Novo cofre"). */
    defaultType?: CreateAccount['type'];
}

const TYPES: Array<{
    value: CreateAccount['type'];
    label: string;
    icon: ElementType;
}> = [
    { value: 'cash', label: 'Dinheiro', icon: Banknote },
    { value: 'checking', label: 'Conta', icon: Wallet },
    { value: 'reserve', label: 'Cofre', icon: Vault },
    { value: 'credit', label: 'Cartão de crédito', icon: CreditCard },
    { value: 'benefit', label: 'Vale (VR/VA)', icon: Utensils },
];

const inputClass =
    'w-full rounded-xl border-2 border-[#E8DCC4] bg-white px-4 py-3 text-[#3D2817] placeholder:text-[#D4C5A9] focus:border-[#6B4E3D] focus:outline-none';

export function CreateAccountDrawer({
    isOpen,
    onClose,
    accounts = [],
    account,
    defaultType,
}: CreateAccountDrawerProps) {
    return (
        <DrawerShell
            isOpen={isOpen}
            onClose={onClose}
            title={
                account
                    ? account.type === 'credit'
                        ? 'Editar Cartão'
                        : 'Editar Conta'
                    : 'Nova Conta'
            }
        >
            {/* key: formulário novo a cada abertura/conta editada */}
            <AccountForm
                key={account?.id ?? `new-${defaultType ?? ''}`}
                onClose={onClose}
                accounts={accounts}
                account={account}
                defaultType={defaultType}
            />
        </DrawerShell>
    );
}

function AccountForm({
    onClose,
    accounts,
    account,
    defaultType,
}: {
    onClose: () => void;
    accounts: Account[];
    account?: Account | null;
    defaultType?: CreateAccount['type'];
}) {
    const { form, submit, isEditing } = useAccountsForm(
        onClose,
        account,
        defaultType,
    );
    const { data, setData, errors } = form;
    const isCard = data.type === 'credit';
    const paymentAccounts = accounts.filter(canMoveMoney);
    const [deleting, setDeleting] = useState(false);

    return (
        <Form
            onSubmit={submit}
            className="flex flex-1 flex-col overflow-y-auto"
        >
            <div className="flex-1 space-y-6 p-4 sm:space-y-8 sm:p-6">
                <div className="space-y-3">
                    <Label
                        htmlFor="account-name"
                        className="font-serif text-[#6B4E3D]"
                    >
                        {isCard ? 'Nome do cartão' : 'Nome da conta'}
                    </Label>
                    <input
                        id="account-name"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        placeholder={
                            isCard ? 'Ex: Nubank Platinum' : 'Ex: Nubank'
                        }
                        aria-invalid={!!errors.name || undefined}
                        className={cn(inputClass, invalidClass(errors.name))}
                    />
                    <FieldError message={errors.name} />
                </div>

                {!isEditing && (
                    <div className="space-y-3">
                        <Label className="font-serif text-[#6B4E3D]">
                            Tipo
                        </Label>
                        <div className="grid grid-cols-2 gap-3">
                            {TYPES.map(({ value, label, icon: Icon }) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => setData('type', value)}
                                    className={cn(
                                        'flex flex-col items-center justify-center gap-2 rounded-xl border-2 p-4 transition-all',
                                        data.type === value
                                            ? 'border-[#3D2817] bg-white text-[#3D2817]'
                                            : 'border-transparent bg-white text-[#D4C5A9] hover:border-[#E8DCC4]',
                                    )}
                                >
                                    <Icon className="h-6 w-6" />
                                    <span className="text-xs font-medium">
                                        {label}
                                    </span>
                                </button>
                            ))}
                        </div>
                        {data.type === 'benefit' && (
                            <p className="text-xs text-[#8B7355]">
                                Ticket, Alelo, VR, VA… Lance o crédito do mês
                                como receita (pode ser recorrente) e as compras
                                como despesa. O saldo aparece à parte do saldo
                                disponível e não serve para pagar fatura, acerto
                                nem transferência.
                            </p>
                        )}
                    </div>
                )}

                {!isCard && (
                    <div className="space-y-3">
                        <Label
                            htmlFor="account-balance"
                            className="font-serif text-[#6B4E3D]"
                        >
                            {isEditing ? 'Saldo atual' : 'Saldo inicial'}
                        </Label>
                        <input
                            id="account-balance"
                            inputMode="decimal"
                            placeholder="0,00"
                            value={data.balance}
                            onChange={(e) =>
                                setData(
                                    'balance',
                                    e.target.value.replace(/[^\d,.-]/g, ''),
                                )
                            }
                            aria-invalid={!!errors.balance || undefined}
                            className={cn(
                                inputClass,
                                invalidClass(errors.balance),
                            )}
                        />
                        <p className="text-xs text-[#8B7355]">
                            {isEditing
                                ? 'Para acertar com o banco. Ajusta o saldo direto: não vira receita nem despesa.'
                                : 'O dinheiro que já está na conta hoje. Não conta como receita.'}
                            {isEditing &&
                                data.type === 'reserve' &&
                                ' Se for rendimento, use "Atualizar saldo" no cofre.'}
                        </p>
                        <FieldError message={errors.balance} />
                    </div>
                )}

                {data.type === 'reserve' && (
                    <ReserveFields
                        data={data}
                        setData={setData}
                        errors={errors}
                        moneyAccounts={paymentAccounts.filter(
                            (a) => a.id !== account?.id,
                        )}
                    />
                )}

                {isCard && (
                    <div className="space-y-5 rounded-2xl border border-[#E8DCC4] bg-[#FBF7F1] p-4">
                        <p className="text-xs text-[#8B7355]">
                            Compras no cartão não mexem no saldo das contas:
                            entram na fatura e o dinheiro só sai quando você
                            paga a fatura.
                        </p>

                        <div className="space-y-2">
                            <Label
                                htmlFor="credit_limit"
                                className="font-serif text-[#6B4E3D]"
                            >
                                Limite (R$)
                            </Label>
                            <input
                                id="credit_limit"
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                value={data.credit_limit}
                                onChange={(e) =>
                                    setData(
                                        'credit_limit',
                                        e.target.value === ''
                                            ? ''
                                            : Number(e.target.value),
                                    )
                                }
                                placeholder="5000,00"
                                aria-invalid={
                                    !!errors.credit_limit || undefined
                                }
                                className={cn(
                                    inputClass,
                                    invalidClass(errors.credit_limit),
                                )}
                            />
                            <FieldError message={errors.credit_limit} />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label
                                    htmlFor="closing_day"
                                    className="font-serif text-[#6B4E3D]"
                                >
                                    Dia do fechamento
                                </Label>
                                <input
                                    id="closing_day"
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={data.closing_day}
                                    onChange={(e) =>
                                        setData(
                                            'closing_day',
                                            e.target.value === ''
                                                ? ''
                                                : Number(e.target.value),
                                        )
                                    }
                                    placeholder="25"
                                    aria-invalid={
                                        !!errors.closing_day || undefined
                                    }
                                    className={cn(
                                        inputClass,
                                        invalidClass(errors.closing_day),
                                    )}
                                />
                                <FieldError message={errors.closing_day} />
                            </div>
                            <div className="space-y-2">
                                <Label
                                    htmlFor="due_day"
                                    className="font-serif text-[#6B4E3D]"
                                >
                                    Dia do vencimento
                                </Label>
                                <input
                                    id="due_day"
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={data.due_day}
                                    onChange={(e) =>
                                        setData(
                                            'due_day',
                                            e.target.value === ''
                                                ? ''
                                                : Number(e.target.value),
                                        )
                                    }
                                    placeholder="5"
                                    aria-invalid={!!errors.due_day || undefined}
                                    className={cn(
                                        inputClass,
                                        invalidClass(errors.due_day),
                                    )}
                                />
                                <FieldError message={errors.due_day} />
                            </div>
                        </div>

                        {paymentAccounts.length > 0 && (
                            <div className="space-y-2">
                                <Label
                                    htmlFor="payment_account_id"
                                    className="font-serif text-[#6B4E3D]"
                                >
                                    Conta que paga a fatura
                                </Label>
                                <select
                                    id="payment_account_id"
                                    value={data.payment_account_id}
                                    onChange={(e) =>
                                        setData(
                                            'payment_account_id',
                                            e.target.value,
                                        )
                                    }
                                    className={cn(
                                        inputClass,
                                        invalidClass(errors.payment_account_id),
                                    )}
                                >
                                    <option value="">Escolher na hora</option>
                                    {paymentAccounts.map((a) => (
                                        <option key={a.id} value={a.id}>
                                            {a.name}
                                        </option>
                                    ))}
                                </select>
                                <FieldError
                                    message={errors.payment_account_id}
                                />
                            </div>
                        )}
                    </div>
                )}

                {isEditing && account && (
                    <div className="rounded-2xl border border-[#E8C4C0] p-4">
                        <p className="font-serif text-[#A65D57]">
                            Zona de perigo
                        </p>
                        <p className="mt-1 mb-3 text-sm text-[#8B7355]">
                            Excluir apaga {isCard ? 'o cartão' : 'a conta'} e
                            todos os lançamentos {isCard ? 'dele' : 'dela'}.
                            Você vê exatamente o que será apagado antes de
                            confirmar.
                        </p>
                        <button
                            type="button"
                            onClick={() => setDeleting(true)}
                            className="inline-flex items-center gap-2 rounded-xl border-2 border-[#A65D57] px-4 py-2 text-sm font-bold text-[#A65D57] transition-colors hover:bg-[#A65D57] hover:text-white"
                        >
                            <Trash2 className="h-4 w-4" />
                            Excluir {isCard ? 'cartão' : 'conta'}
                        </button>
                        <DeleteAccountModal
                            account={account}
                            isOpen={deleting}
                            onClose={() => setDeleting(false)}
                            onDeleted={onClose}
                        />
                    </div>
                )}
            </div>

            <div className="space-y-3 border-t border-[#E8DCC4] bg-[#F5EFE6] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
                <FormErrors
                    errors={errors}
                    shown={[
                        'name',
                        'balance',
                        'credit_limit',
                        'closing_day',
                        'due_day',
                        'payment_account_id',
                        'goal_amount',
                        'goal_date',
                        'auto_amount',
                        'auto_day',
                        'auto_from_account_id',
                    ]}
                />
                <button
                    type="submit"
                    disabled={form.processing}
                    className="w-full rounded-xl bg-[#8B7355] py-4 text-lg font-medium text-[#F5EFE6] shadow-lg transition-colors hover:bg-[#6B4E3D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {isEditing
                        ? 'Salvar alterações'
                        : isCard
                          ? 'Criar cartão'
                          : 'Criar conta'}
                </button>
            </div>
        </Form>
    );
}
