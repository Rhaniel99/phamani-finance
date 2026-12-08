import { useForm } from '@inertiajs/react';
import { scrollToFirstError } from '@/components/phamani/form/field-error';
import { store, update } from '@/routes/categories';
import type { Category, CreateCategory } from '@/types/phamani';

function initialData(category?: Category | null): CreateCategory {
    return {
        name: category?.name ?? '',
        type: category?.type ?? 'expense',
        color: category?.color ?? 'brown',
        icon: category?.icon ?? 'tag',
    };
}

/** Sem `category` cria; com `category` edita. */
export function useCategoryForm(
    onSuccess?: () => void,
    category?: Category | null,
) {
    const form = useForm<CreateCategory>(initialData(category));

    function submit() {
        form.clearErrors();
        if (!form.data.name.trim()) {
            form.setError('name', 'Dê um nome para a categoria.');
            scrollToFirstError();

            return;
        }

        form.submit(category ? update(category.id) : store(), {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                if (!category) form.reset();
                onSuccess?.();
            },
            onError: () => scrollToFirstError(),
        });
    }

    return { form, submit, isEditing: !!category };
}
