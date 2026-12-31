import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/shared/types/domain';
import { netToman } from '@/features/transactions/utils/describe-transaction';
import { cashKind } from './cash-kind';

const tx = (type: Transaction['type'], toman: number, is_loan_flow = false) =>
  ({ type, amount_toman_at_time: toman, is_loan_flow }) as Transaction;

describe('cashKind', () => {
  it('splits income, expense and loan money', () => {
    expect(cashKind(tx('INCOME', 1))).toBe('income');
    expect(cashKind(tx('EXPENSE', 1))).toBe('expense');
    expect(cashKind(tx('INCOME', 1, true))).toBe('loan');
    expect(cashKind(tx('EXPENSE', 1, true))).toBe('loan');
    expect(cashKind(tx('TRANSFER', 1))).toBeNull();
    // Rows from before the column existed have no flag.
    expect(cashKind({ type: 'INCOME' })).toBe('income');
  });

  it('keeps loan money out of totals and reports it apart', () => {
    const rows = [tx('INCOME', 100), tx('EXPENSE', 30), tx('INCOME', 500, true), tx('EXPENSE', 40, true)];
    expect(netToman(rows)).toEqual({ income: 100, expense: 30, loan: 460, unpriced: 0 });
  });
});
