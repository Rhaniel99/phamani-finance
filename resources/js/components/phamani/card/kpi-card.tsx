import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { ElementType } from 'react';
import { Card } from '@/components/phamani/ui/card';
import { cn } from '@/lib/utils';

interface KPICardProps {
    title: string;
    value: string;
    trend?: string;
    trendUp?: boolean;
    icon: ElementType;
    variant?: 'default' | 'primary';
    /** Linha extra abaixo do valor (ex.: faturas em aberto). */
    footnote?: string;
    className?: string;
}

export function KPICard({
    title,
    value,
    trend,
    trendUp,
    icon: Icon,
    variant = 'default',
    footnote,
    className,
}: KPICardProps) {
    const primary = variant === 'primary';

    return (
        <Card
            variant="interactive"
            className={cn(
                'relative min-w-0 overflow-hidden p-4 sm:p-6',
                className,
                primary
                    ? 'border-2 border-[#3D2817] bg-[#E8DCC4]'
                    : 'bg-[#FBF7F1]',
            )}
        >
            <div className="mb-3 flex items-start justify-between gap-2 sm:mb-4">
                <div
                    className={cn(
                        'flex shrink-0 items-center justify-center rounded-xl p-2 sm:rounded-2xl sm:p-3',
                        primary
                            ? 'bg-[#3D2817] text-[#F5EFE6]'
                            : 'bg-[#E8DCC4] text-[#6B4F3A]',
                    )}
                >
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>

                {trend && (
                    <div
                        className={cn(
                            'flex min-w-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] font-bold sm:gap-1 sm:px-2 sm:text-xs',
                            trendUp
                                ? 'bg-[#E3F9E5] text-[#1F5428]'
                                : 'bg-[#FCE7E7] text-[#D4183D]',
                        )}
                    >
                        {trendUp ? (
                            <ArrowUpRight className="h-3 w-3" />
                        ) : (
                            <ArrowDownRight className="h-3 w-3" />
                        )}
                        {trend}
                    </div>
                )}
            </div>

            <p className="mb-1 text-xs font-medium text-[#8B7355] sm:text-sm">
                {title}
            </p>
            <h3
                className={cn(
                    'font-bold break-words text-[#3D2817] tabular-nums',
                    primary
                        ? 'text-3xl'
                        : 'text-xl min-[400px]:text-2xl sm:text-3xl',
                )}
            >
                {value}
            </h3>
            {footnote && (
                <p className="mt-2 text-[11px] font-medium text-[#6B4E3D] sm:text-xs">
                    {footnote}
                </p>
            )}
        </Card>
    );
}
