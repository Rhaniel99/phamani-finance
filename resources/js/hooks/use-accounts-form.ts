import { useForm } from '@inertiajs/react';
import { scrollToFirstError } from '@/components/phamani/form/field-error';
import { store, update } from '@/routes/accounts';
import type { Account, CreateAccount } from '@/types/phamani';

function initialData(
    account?: Account | null,
    defaultType: CreateAccount['type'] = 'checking',
): CreateAccount {
    return {
        name: account?.name ?? '',
        type: (account?.type as CreateAccount['type']) ?? defaultType,
        credit_limit:
            account?.credit_limit != null ? Number(account.credit_limit) : '',
        closing_day: account?.closing_day ?? '',
        due_day: account?.due_day ?? '',
        payment_account_id: account?.payment_account_id ?? '',
        balance:
            account && account.type !== 'credit'
                ? String(Number(account.balance)).replace('.', ',')
                : '',
        goal_amount:
            account?.goal_amount != null
                ? String(Number(account.goal_amount))
                : '',
        goal_date: account?.goal_date?.slice(0, 10) ?? '',
        auto_enabled: account?.auto_amount != null,
        auto_amount:
            account?.auto_amount != null
                ? String(Number(account.auto_amount))
                : '',
        auto_day: account?.auto_day ?? 6,
        auto_business_day: account?.auto_business_day ?? true,
        auto_from_account_id: account?.auto_from_account_id ?? '',
    };
}

/** Saldo: aceita zero e negativo; vazio → null. */
const signedMoney = (value: string): number | null => {
    const v = value.trim();
    if (v === '' || v === '-') return null;
    const n = Number(
        v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v,
    );
    return Number.isFinite(n) ? n : null;
};

/** "1.500,50" ou "1500.50" → 1500.5; vazio ou zero → null. */
const money = (value: string): number | null => {
    const n = Number(
        value.includes(',')
            ? value.replace(/\./g, '').replace(',', '.')
            : value,
    );
    return value.trim() !== '' && n > 0 ? n : null;
};

/**
 * Formulário de conta/cartão. Sem `account` cria; com `account` edita
 * (o tipo não muda na edição).
 */
export function useAccountsForm(
    onSuccess?: () => void,
    account?: Account | null,
    defaultType?: CreateAccount['type'],
) {
    const initial = initialData(account, defaultType);
    const form = useForm<CreateAccount>(initial);

    function submit() {
        form.clearErrors();
        if (!form.data.name.trim()) {
            form.setError(
                'name',
                form.data.type === 'credit'
                    ? 'Dê um nome para o cartão.'
                    : 'Dê um nome para a conta.',
            );
            scrollToFirstError();

            return;
        }

        form.transform(({ auto_enabled, ...data }) => {
            const isReserve = data.type === 'reserve';
            const auto = isReserve && auto_enabled;

            return {
                ...data,
                payment_account_id: data.payment_account_id || null,
                // Vazio: cria com 0. Na edição, só manda se você mudou o campo
                // (não sobrescreve um saldo que mudou enquanto o formulário estava aberto).
                balance:
                    data.type === 'credit' ||
                    (account && data.balance === initial.balance)
                        ? null
                        : signedMoney(data.balance),
                goal_amount: isReserve ? money(data.goal_amount) : null,
                goal_date: isReserve && data.goal_date ? data.goal_date : null,
                auto_amount: auto ? money(data.auto_amount) : null,
                auto_day: auto ? data.auto_day || null : null,
                auto_business_day: auto && data.auto_business_day,
                auto_from_account_id: auto
                    ? data.auto_from_account_id || null
                    : null,
            };
        });

        form.submit(account ? update(account.id) : store(), {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                if (!account) form.reset();
                onSuccess?.();
            },
            onError: () => scrollToFirstError(),
        });
    }

    return { form, submit, isEditing: !!account };
}
