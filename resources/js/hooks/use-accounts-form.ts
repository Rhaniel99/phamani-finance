import { useForm } from '@inertiajs/react';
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
    const form = useForm<CreateAccount>(initialData(account, defaultType));

    function submit() {
        form.transform(({ auto_enabled, ...data }) => {
            const isReserve = data.type === 'reserve';
            const auto = isReserve && auto_enabled;

            return {
                ...data,
                payment_account_id: data.payment_account_id || null,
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
        });
    }

    return { form, submit, isEditing: !!account };
}
