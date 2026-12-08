import { router } from '@inertiajs/react';
import {
    BarChart3,
    Layers,
    Loader2,
    TrendingDown,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { KPICard } from '@/components/phamani/card/kpi-card';
import { Badge } from '@/components/phamani/ui/badge';
import { Card } from '@/components/phamani/ui/card';
import { CashFlowChart, CategoryPieChart } from '@/components/phamani/ui/chart';
import { formatCurrency, formatTrend } from '@/lib/format';
import type {
    CashFlowPoint,
    CategoryPiePoint,
    DashboardPeriod,
    Kpis,
} from '@/types/phamani';

interface DashboardContentProps {
    kpis: Kpis;
    period: DashboardPeriod;
    cashFlow: CashFlowPoint[];
    categoryPie: CategoryPiePoint[];
}

export function DashboardContent({
    kpis,
    period,
    cashFlow,
    categoryPie,
}: DashboardContentProps) {
    const [loading, setLoading] = useState(false);

    function changePeriod(next: DashboardPeriod) {
        if (next === period) return;

        router.reload({
            data: { period: next },
            only: ['cashFlow', 'categoryPie', 'period'],
            onStart: () => setLoading(true),
            onFinish: () => setLoading(false),
        });
    }

    const periodLabel = period === 'monthly' ? 'este mês' : 'este ano';

    return (
        <>
            <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
                <KPICard
                    title="Saldo disponível"
                    value={formatCurrency(kpis.total_balance)}
                    icon={Wallet}
                    variant="primary"
                    className="col-span-2 md:col-span-1"
                    footnote={
                        [
                            kpis.reserve_balance !== 0 &&
                                `Guardado: ${formatCurrency(kpis.reserve_balance)}`,
                            kpis.benefit_balance !== 0 &&
                                `Vale: ${formatCurrency(kpis.benefit_balance)}`,
                            kpis.open_invoices > 0 &&
                                `Faturas em aberto: ${formatCurrency(kpis.open_invoices)}`,
                        ]
                            .filter(Boolean)
                            .join(' · ') || undefined
                    }
                />
                <KPICard
                    title="Receitas do mês"
                    value={formatCurrency(kpis.income.value)}
                    footnote={
                        kpis.income.benefit > 0
                            ? `Inclui ${formatCurrency(kpis.income.benefit)} de vale`
                            : undefined
                    }
                    trend={formatTrend(kpis.income.trend)}
                    trendUp={kpis.income.trend?.direction === 'up'}
                    icon={TrendingUp}
                />
                <KPICard
                    title="Despesas do mês"
                    value={formatCurrency(kpis.expense.value)}
                    footnote={
                        kpis.overdue.count > 0
                            ? `${kpis.overdue.count} atrasada${kpis.overdue.count > 1 ? 's' : ''} · ${formatCurrency(kpis.overdue.amount)}`
                            : undefined
                    }
                    trend={formatTrend(kpis.expense.trend)}
                    trendUp={kpis.expense.trend?.direction === 'down'}
                    icon={TrendingDown}
                />
                <KPICard
                    title="Parcelamentos"
                    value={formatCurrency(kpis.installments.value)}
                    icon={Layers}
                    className="col-span-2 sm:col-span-1"
                />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-3">
                <Card className="min-h-0 min-w-0 p-4 sm:p-6 md:col-span-2">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 sm:mb-6">
                        <div>
                            <h3 className="font-bold text-[#3D2817]">
                                Fluxo de Caixa
                            </h3>
                            <p className="text-sm text-[#8B7355]">
                                Entradas vs Saídas {periodLabel}
                            </p>
                        </div>
                        <div className="flex gap-2">
                            <Badge
                                variant={
                                    period === 'monthly' ? 'default' : 'outline'
                                }
                                onClick={() => changePeriod('monthly')}
                            >
                                Mensal
                            </Badge>
                            <Badge
                                variant={
                                    period === 'yearly' ? 'default' : 'outline'
                                }
                                onClick={() => changePeriod('yearly')}
                            >
                                Anual
                            </Badge>
                        </div>
                    </div>

                    <div className="relative h-56 w-full overflow-hidden sm:h-72">
                        {loading && (
                            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F5EFE6]/60">
                                <Loader2 className="h-6 w-6 animate-spin text-[#6B4F3A]" />
                            </div>
                        )}
                        {cashFlow.every((p) => !p.income && !p.expense) ? (
                            <EmptyChart
                                text={`Nenhuma movimentação ${periodLabel}.`}
                            />
                        ) : (
                            <CashFlowChart data={cashFlow} />
                        )}
                    </div>
                </Card>

                <Card className="min-w-0 p-4 sm:p-6">
                    <div className="mb-4 sm:mb-6">
                        <h3 className="font-bold text-[#3D2817]">Categorias</h3>
                        <p className="text-sm text-[#8B7355]">
                            Despesas {periodLabel}
                        </p>
                    </div>
                    <div className="h-64 w-full sm:h-72">
                        {categoryPie.length === 0 ? (
                            <EmptyChart
                                text={`Nenhuma despesa ${periodLabel}.`}
                            />
                        ) : (
                            <CategoryPieChart data={categoryPie} />
                        )}
                    </div>
                </Card>
            </div>
        </>
    );
}

function EmptyChart({ text }: { text: string }) {
    return (
        <div className="flex h-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D4C5A9] text-center text-sm text-[#8B7355]">
            <BarChart3 className="h-8 w-8 text-[#D4C5A9]" aria-hidden />
            {text}
        </div>
    );
}
