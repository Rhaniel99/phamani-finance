import { useForm } from '@inertiajs/react';
import { scrollToFirstError } from '@/components/phamani/form/field-error';
import { today } from '@/lib/format';
import { splitFromTransaction } from '@/lib/split';
import { store, update } from '@/routes/transactions';
import type { Transaction, TransactionFormData } from '@/types/phamani';

function initialData(
    transaction?: Transaction | null,
    defaultAccountId?: string,
): TransactionFormData {
    return {
        // Parcelas guardam o nome com "(n/total)"; a descrição é o nome limpo.
        description: transaction
            ? (transaction.description ?? transaction.name)
            : '',
        // Numa divisão o campo "valor" é o total; a sua parte é calculada.
        amount: transaction
            ? Number(transaction.total_amount ?? transaction.amount)
            : '',
        type: transaction?.type ?? 'expense',
        category_id: transaction?.category_id ?? '',
        account_id: transaction?.account_id ?? defaultAccountId ?? '',
        date: transaction ? transaction.date.slice(0, 10) : today(),

        is_installment: false,
        installments_count: 2,
        installment_start: 1,
        // Padrão: valor da parcela (o número que aparece no boleto/fatura).
        amount_mode: 'installment',
        apply_to_following: false,
        split: transaction ? splitFromTransaction(transaction) : null,
        auto_pay: false,
        is_recurring: false,
        frequency: 'monthly',
        tags: transaction?.tags?.map((t) => t.name) ?? [],
        destination_account_id: transaction?.destination_account_id ?? '',
    };
}

/**
 * Formulário de transação. Sem `transaction` cria uma nova;
 * com `transaction` edita a existente.
 */
export function useTransactionForm(
    transaction?: Transaction | null,
    onSuccess?: () => void,
    defaultAccountId?: string,
) {
    const form = useForm<TransactionFormData>(
        initialData(transaction, defaultAccountId),
    );

    /**
     * Confere o básico antes de ir ao servidor: no celular a resposta demora e
     * o erro aparecia só depois. O servidor continua validando tudo.
     */
    function localErrors(): Partial<Record<keyof TransactionFormData, string>> {
        const d = form.data;
        const errors: Partial<Record<keyof TransactionFormData, string>> = {};

        if (d.amount === '' || Number(d.amount) <= 0) {
            errors.amount = 'Informe um valor maior que zero.';
        }
        if (!d.description.trim()) {
            errors.description = 'Dê um nome para a transação.';
        }
        if (!d.category_id) {
            errors.category_id = 'Escolha uma categoria.';
        }
        if (!d.split?.paid_by_contact_id && !d.account_id) {
            errors.account_id = 'Escolha uma conta.';
        }
        if (!d.date) {
            errors.date = 'Informe a data.';
        }
        if (
            d.is_installment &&
            (!d.installments_count || d.installments_count < 2)
        ) {
            errors.installments_count =
                'Parcelado precisa ter pelo menos 2 parcelas.';
        }
        if (
            d.is_installment &&
            d.installment_start > (d.installments_count || 0)
        ) {
            errors.installment_start =
                'A parcela inicial não pode passar do total de parcelas.';
        }

        return errors;
    }

    function submit() {
        const errors = localErrors();
        form.clearErrors();
        if (Object.keys(errors).length > 0) {
            form.setError(errors);
            scrollToFirstError();

            return;
        }

        form.transform((data) => ({
            ...data,
            destination_account_id:
                data.type === 'expense' && !data.is_recurring
                    ? data.destination_account_id || null
                    : null,
        }));

        // O redirect "back" do Laravel recarrega a página atual com KPIs, gráficos e listas atualizados.
        form.submit(transaction ? update(transaction.id) : store(), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onSuccess?.();
            },
            onError: () => scrollToFirstError(),
        });
    }

    return { form, submit, isEditing: !!transaction };
}
