import type { Transaction } from '@/shared/types/domain';

/**
 * What a row means for cashflow. Borrowed money is not income and paying a
 * loan back is not spending, so both are `loan` and stay out of every income /
 * expense total. They still move wallet balances like any other row.
 */
export type CashKind = 'income' | 'expense' | 'loan';

export function cashKind(tx: Pick<Transaction, 'type' | 'is_loan_flow'>): CashKind | null {
  if (tx.type !== 'INCOME' && tx.type !== 'EXPENSE') return null;
  if (tx.is_loan_flow) return 'loan';
  return tx.type === 'INCOME' ? 'income' : 'expense';
}
