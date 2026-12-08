import { Head } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { AcertoPanel } from '@/components/phamani/dashboard/acerto-panel';
import { DashboardContent } from '@/components/phamani/dashboard/dashboard-content';
import { DashboardHeader } from '@/components/phamani/dashboard/dashboard-header';
import { DashboardMain } from '@/components/phamani/dashboard/dashboard-main';
import { DashboardSidebar } from '@/components/phamani/dashboard/dashboard-sidebar';
import { NewTransactionModal } from '@/components/phamani/modal/new-transaction-modal';
import type {
    Account,
    CashFlowPoint,
    Category,
    CategoryPiePoint,
    DashboardPeriod,
    Kpis,
    Payable,
    Receivable,
    Transaction,
} from '@/types/phamani';

interface DashboardProps {
    period: DashboardPeriod;
    kpis: Kpis;
    cashFlow: CashFlowPoint[];
    categoryPie: CategoryPiePoint[];
    recentTransactions: Transaction[];
    accounts: Account[];
    receivables: Receivable[];
    payables: Payable[];
    categories: Category[];
}

export default function Dashboard({
    period,
    kpis,
    cashFlow,
    categoryPie,
    recentTransactions,
    accounts,
    receivables,
    payables,
    categories,
}: DashboardProps) {
    const [isNewTransactionOpen, setIsNewTransactionOpen] = useState(false);

    return (
        <>
            <Head title="Dashboard" />

            <div className="px-4 pt-4 pb-24 sm:p-6 md:p-8">
                <DashboardHeader
                    title="Phamani"
                    subtitle="Gestão Financeira Pessoal"
                />

                <DashboardMain
                    left={
                        <>
                            <DashboardContent
                                kpis={kpis}
                                period={period}
                                cashFlow={cashFlow}
                                categoryPie={categoryPie}
                            />
                            {/* Acerto na largura toda: a lateral fica só com o dia a dia */}
                            <AcertoPanel
                                receivables={receivables}
                                payables={payables}
                                accounts={accounts}
                            />
                        </>
                    }
                    right={
                        <DashboardSidebar
                            recentTransactions={recentTransactions}
                            accounts={accounts}
                            onNewTransaction={() =>
                                setIsNewTransactionOpen(true)
                            }
                        />
                    }
                />

                {/* Celular/tablet: o botão grande da lateral fica lá embaixo; este fica sempre à mão. */}
                <button
                    type="button"
                    onClick={() => setIsNewTransactionOpen(true)}
                    className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex h-14 items-center gap-2 rounded-full bg-[#3D2817] px-5 font-semibold text-[#F5EFE6] shadow-[0_8px_24px_rgba(61,40,23,0.35)] transition-transform active:scale-95 lg:hidden"
                >
                    <Plus className="h-5 w-5" aria-hidden />
                    Nova transação
                </button>

                <NewTransactionModal
                    isOpen={isNewTransactionOpen}
                    onClose={() => setIsNewTransactionOpen(false)}
                    categories={categories}
                    accounts={accounts}
                />
            </div>
        </>
    );
}
