import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Erros dos formulários: a mensagem fica logo abaixo do campo, com ícone, e
 * o campo ganha borda vermelha (`invalidClass`). Ao enviar com erro, a tela
 * rola até o primeiro (`scrollToFirstError`).
 */
export function FieldError({
    message,
    className,
}: {
    message?: string | null;
    className?: string;
}) {
    if (!message) return null;

    return (
        <p
            role="alert"
            data-field-error
            className={cn(
                'mt-1.5 ml-1 flex items-start gap-1.5 text-xs font-medium text-[#B42318]',
                className,
            )}
        >
            <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{message}</span>
        </p>
    );
}

/** Borda vermelha no campo com erro (junta com a classe normal do input). */
export function invalidClass(hasError: unknown): string {
    return hasError
        ? 'border-[#E5484D] bg-[#FFF8F7] focus:border-[#B42318]'
        : '';
}

/**
 * Erros que não pertencem a nenhum campo visível (ex.: "Esta fatura já está paga",
 * regra da divisão, conta excluída). Sem isso, o envio falhava em silêncio.
 *
 * @param shown chaves que o formulário já mostra junto do campo; prefixos com "*"
 *              (ex.: "tags.*") cobrem as subchaves.
 */
export function FormErrors({
    errors,
    shown = [],
    className,
}: {
    errors: Partial<Record<string, string>>;
    shown?: string[];
    className?: string;
}) {
    const covered = (key: string) =>
        shown.some((s) =>
            s.endsWith('*') ? key.startsWith(s.slice(0, -1)) : s === key,
        );
    const messages = [
        ...new Set(
            Object.entries(errors)
                .filter(([key, msg]) => msg && !covered(key))
                .map(([, msg]) => msg as string),
        ),
    ];

    if (messages.length === 0) return null;

    return (
        <div
            role="alert"
            data-field-error
            className={cn(
                'flex items-start gap-2 rounded-2xl border border-[#F4C7C3] bg-[#FFF4F2] px-4 py-3 text-sm text-[#912018]',
                className,
            )}
        >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="space-y-0.5">
                {messages.length === 1 ? (
                    <p>{messages[0]}</p>
                ) : (
                    <>
                        <p className="font-semibold">
                            Confira antes de salvar:
                        </p>
                        <ul className="list-disc space-y-0.5 pl-4">
                            {messages.map((m) => (
                                <li key={m}>{m}</li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
        </div>
    );
}

/** Depois de um envio com erro: leva até a primeira mensagem (útil no celular). */
export function scrollToFirstError() {
    requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('[data-field-error]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}
