import { today } from '@/lib/format';

/** "Hoje", "Ontem", "Amanhã" ou "Qui, 26 de nov" (com o ano se não for o atual). */
export function dayLabel(date: string): string {
    const todayStr = today();
    const [y, m, d] = date.slice(0, 10).split('-').map(Number);
    const value = new Date(y, m - 1, d);
    const base = new Date(`${todayStr}T00:00:00`);
    const diff = Math.round((value.getTime() - base.getTime()) / 86_400_000);

    if (diff === 0) return 'Hoje';
    if (diff === -1) return 'Ontem';
    if (diff === 1) return 'Amanhã';

    const label = value.toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        ...(y !== base.getFullYear() ? { year: 'numeric' } : {}),
    });

    return label.charAt(0).toUpperCase() + label.slice(1).replace(/\./g, '');
}

/**
 * Agrupa por dia (AAAA-MM-DD), do mais recente para o mais antigo,
 * mantendo a ordem original dentro de cada dia.
 */
export function groupByDay<T>(
    items: T[],
    dateOf: (item: T) => string,
): { date: string; items: T[] }[] {
    const map = new Map<string, T[]>();

    for (const item of items) {
        const day = dateOf(item).slice(0, 10);
        const list = map.get(day);
        if (list) list.push(item);
        else map.set(day, [item]);
    }

    return [...map.entries()]
        .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
        .map(([date, list]) => ({ date, items: list }));
}
