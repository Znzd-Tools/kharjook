/**
 * Bank fee of a transaction. It is its own EXPENSE row (category «کارمزد»,
 * same Toman wallet and date), so every balance and report stays right.
 * `operation_id` of the fee row = id of its transaction: deleting the
 * transaction also deletes its fee. (Converts use operation_id on BUY / SELL
 * rows only, so the two never mix.)
 */
import type { Category, Transaction, Wallet } from '@/shared/types/domain';
import type { FormState } from './transaction-form-types';

export const FEE_CATEGORY_NAME = 'کارمزد';
/** Common card and bank transfer fees, always offered. */
const COMMON_FEES = [2_150, 6_000];

export const findFeeCategory = (categories: Category[]) =>
  categories.find((c) => c.kind === 'expense' && c.name.trim() === FEE_CATEGORY_NAME);

/** The Toman wallet the bank takes the fee from; null when there is none. */
export function feeWalletOf(form: FormState, wallets: Wallet[]): Wallet | null {
  const fromTarget = form.type === 'SELL' || form.type === 'INCOME';
  const kind = fromTarget ? form.targetKind : form.sourceKind;
  const id = fromTarget ? form.targetId : form.sourceId;
  const wallet = kind === 'wallet' ? wallets.find((w) => w.id === id) : undefined;
  return wallet?.currency === 'IRT' ? wallet : null;
}

/** The two fees used most since `sinceDate` plus the common ones, smallest first. */
export function feeSuggestions(transactions: Transaction[], wallets: Wallet[], feeCategoryId: string | undefined, sinceDate: string): number[] {
  const toman = new Set(wallets.filter((w) => w.currency === 'IRT').map((w) => w.id));
  const counts = new Map<number, number>();
  for (const t of transactions) {
    if (!feeCategoryId || t.category_id !== feeCategoryId || t.date_string < sinceDate) continue;
    if (!t.source_wallet_id || !toman.has(t.source_wallet_id)) continue;
    const amount = Number(t.source_amount);
    if (amount > 0) counts.set(amount, (counts.get(amount) ?? 0) + 1);
  }
  const mine = [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([amount]) => amount);
  return [...new Set([...mine, ...COMMON_FEES])].sort((a, b) => a - b);
}

/** The form of the fee row, to save with the same builder as any expense. */
export function feeForm(form: FormState, wallet: Wallet, amount: number, categoryId: string): FormState {
  return {
    ...form,
    type: 'EXPENSE',
    sourceKind: 'wallet',
    sourceId: wallet.id,
    sourceAmount: String(amount),
    targetKind: null,
    targetId: null,
    targetAmount: '',
    priceToman: '',
    categoryId,
    note: '',
  };
}

/** `rows` plus the fee rows that belong to them. */
export function withFees(rows: Transaction[], transactions: Transaction[]): Transaction[] {
  const ids = new Set(rows.map((r) => r.id));
  return [...rows, ...transactions.filter((t) => t.type === 'EXPENSE' && t.operation_id && ids.has(t.operation_id) && !ids.has(t.id))];
}
