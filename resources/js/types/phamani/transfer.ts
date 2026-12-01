import type { Account } from './account';

/** Transferência entre contas suas: não é receita nem despesa. */
export interface Transfer {
    id: string;
    from_account_id: string;
    to_account_id: string;
    amount: string;
    date: string;
    description: string | null;
    from_account: Pick<Account, 'id' | 'name' | 'type'> | null;
    to_account: Pick<Account, 'id' | 'name' | 'type'> | null;
}
