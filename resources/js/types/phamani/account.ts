export type AccountType =
    | 'cash'
    | 'checking'
    | 'savings'
    | 'credit'
    | 'benefit'
    | 'reserve'
    | 'debt'
    | 'other';

export type InvoiceStatus = 'open' | 'closed' | 'paid';

export interface CardInvoiceSummary {
    id: string | null;
    /** 1º dia do mês de vencimento ("fatura de dezembro") */
    reference_month: string;
    closing_date: string;
    due_date: string;
    total: number;
    status: InvoiceStatus;
}

export interface CardSummary {
    limit: number | null;
    /** Soma das faturas não pagas (inclui parcelas futuras). */
    used: number;
    available: number | null;
    current_invoice: CardInvoiceSummary | null;
}

export interface Account {
    id: string;
    name: string;
    type: AccountType;
    /** decimal serializado pelo Laravel como string ("123.45") */
    balance: string | number;

    // Cartão de crédito
    credit_limit?: string | number | null;
    closing_day?: number | null;
    due_day?: number | null;
    payment_account_id?: string | null;
    card?: CardSummary;

    // Cofre
    goal_amount?: string | number | null;
    goal_date?: string | null;
    auto_amount?: string | number | null;
    auto_day?: number | null;
    auto_business_day?: boolean;
    auto_from_account_id?: string | null;
    reserve?: ReserveSummary;
}

/** Progresso do cofre (calculado no servidor). */
export interface ReserveSummary {
    saved: number;
    goal: number | null;
    goal_date: string | null;
    percent: number | null;
    remaining: number | null;
    months_left: number | null;
    /** Quanto guardar por mês para chegar na meta até a data. */
    monthly_needed: number | null;
    reached: boolean;
    auto: {
        amount: number;
        day: number;
        business_day: boolean;
        from_account_id: string | null;
        next_date: string | null;
        on_track: boolean | null;
    } | null;
}

export interface Invoice extends CardInvoiceSummary {
    id: string;
    paid_at: string | null;
    paid_amount: number | null;
    paid_from_account_id: string | null;
}

export interface CreateAccount {
    name: string;
    type: Extract<
        AccountType,
        'cash' | 'checking' | 'savings' | 'credit' | 'benefit' | 'reserve'
    >;
    credit_limit: number | '';
    closing_day: number | '';
    due_day: number | '';
    payment_account_id: string;
    /** Criar: saldo inicial. Editar: saldo atual (correção). Não é receita. */
    balance: string;
    // Cofre
    goal_amount: string;
    goal_date: string;
    auto_enabled: boolean;
    auto_amount: string;
    auto_day: number | '';
    auto_business_day: boolean;
    auto_from_account_id: string;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
    cash: 'Dinheiro',
    checking: 'Conta Corrente',
    savings: 'Poupança',
    credit: 'Cartão de crédito',
    benefit: 'Vale (VR/VA)',
    reserve: 'Cofre',
    debt: 'Dívida',
    other: 'Outra',
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
    open: 'Aberta',
    closed: 'Fechada',
    paid: 'Paga',
};

export const isCreditCard = (account: Pick<Account, 'type'>): boolean =>
    account.type === 'credit';

/** Vale (VR/VA): só paga despesas; fica fora do saldo disponível, de transferências, faturas e acerto. */
export const isBenefit = (account: Pick<Account, 'type'>): boolean =>
    account.type === 'benefit';

/** Dinheiro livre: paga fatura e acerto e entra em transferências (não é cartão, vale nem cofre). */
export const canMoveMoney = (account: Pick<Account, 'type'>): boolean =>
    account.type === 'cash' ||
    account.type === 'checking' ||
    account.type === 'savings';

/** Cofre: dinheiro guardado, fora do saldo disponível; entra e sai por transferência. */
export const isReserve = (account: Pick<Account, 'type'>): boolean =>
    account.type === 'reserve';

/** Pode entrar em transferência (dinheiro livre ou cofre). */
export const canTransfer = (account: Pick<Account, 'type'>): boolean =>
    canMoveMoney(account) || isReserve(account);
