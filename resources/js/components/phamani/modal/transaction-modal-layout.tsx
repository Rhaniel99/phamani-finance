import { X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CreateAccountDrawer } from '@/components/phamani/drawer/create-account-drawer';
import { CreateCategoryDrawer } from '@/components/phamani/drawer/create-category-drawer';
import { TransactionForm } from '@/components/phamani/modal/transaction-form';
import { TransactionPreview } from '@/components/phamani/modal/transaction-preview';
import { useTransactionForm } from '@/hooks/use-transaction-form';
import type { Account, Category, Transaction } from '@/types/phamani';

interface TransactionModalLayoutProps {
    onClose: () => void;
    categories: Category[];
    accounts: Account[];
    /** Quando informado, o modal edita esta transação. */
    transaction?: Transaction | null;
    /** Conta pré-selecionada numa nova transação (ex.: página do cartão). */
    defaultAccountId?: string;
}

export function TransactionModalLayout({
    onClose,
    categories,
    accounts,
    transaction,
    defaultAccountId,
}: TransactionModalLayoutProps) {
    const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
    const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false);
    // null = criando; preenchido = editando
    const [editingAccount, setEditingAccount] = useState<Account | null>(null);
    const [editingCategory, setEditingCategory] = useState<Category | null>(
        null,
    );

    function openAccountDrawer(account: Account | null) {
        setEditingAccount(account);
        setAccountDrawerOpen(true);
    }

    function openCategoryDrawer(category: Category | null) {
        setEditingCategory(category);
        setCategoryDrawerOpen(true);
    }

    const { form, submit, isEditing } = useTransactionForm(
        transaction,
        onClose,
        defaultAccountId,
    );

    // Fecha com ESC (quando nenhum drawer estiver aberto)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !accountDrawerOpen && !categoryDrawerOpen)
                onClose();
        };

        window.addEventListener('keydown', onKey);

        return () => window.removeEventListener('keydown', onKey);
    }, [accountDrawerOpen, categoryDrawerOpen, onClose]);

    return (
        <>
            <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-[#3D2817]/60 backdrop-blur-sm md:items-center md:p-4">
                <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-label={
                        isEditing ? 'Editar transação' : 'Nova transação'
                    }
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="relative flex h-[100dvh] w-full max-w-6xl flex-col overflow-hidden bg-[#F5EFE6] shadow-2xl md:h-[85vh] md:flex-row md:rounded-[2rem] md:border-2 md:border-[#E8DCC4]"
                >
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fechar"
                        className="absolute top-4 right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full text-[#6B4E3D] hover:bg-[#E8DCC4] hover:text-[#3D2817] md:top-6 md:right-6"
                    >
                        <X className="h-6 w-6" />
                    </button>

                    <TransactionForm
                        form={form}
                        categories={categories}
                        accounts={accounts}
                        onSubmit={submit}
                        isEditing={isEditing}
                        isInstallmentParcel={!!transaction?.installment_id}
                        onCreateCategory={() => openCategoryDrawer(null)}
                        onCreateAccount={() => openAccountDrawer(null)}
                        onEditCategory={openCategoryDrawer}
                        onEditAccount={openAccountDrawer}
                    />

                    <TransactionPreview
                        data={form.data}
                        categories={categories}
                        accounts={accounts}
                    />
                </motion.div>
            </div>

            <CreateAccountDrawer
                isOpen={accountDrawerOpen}
                onClose={() => setAccountDrawerOpen(false)}
                accounts={accounts}
                account={editingAccount}
            />
            <CreateCategoryDrawer
                isOpen={categoryDrawerOpen}
                onClose={() => setCategoryDrawerOpen(false)}
                category={editingCategory}
            />
        </>
    );
}
