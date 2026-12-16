import type { Transaction, Wallet, CurrencyRate } from '@/shared/types/domain';
import type { RateHistories } from '@/shared/utils/rate-history';
import { tomanPerUnit } from '@/shared/utils/currency-conversion';

// Read model only: never write a reconstructed price into a ledger snapshot.
export function withLegacyAmounts(
  rows: Transaction[],
  wallets: Wallet[],
  rates: CurrencyRate[],
  history: RateHistories
) {
  const byId = new Map(wallets.map((w) => [w.id, w.currency]));
  return rows.map((t) => {
    if (t.amount_toman_at_time != null || (t.type !== 'EXPENSE' && t.type !== 'INCOME')) return t;
    const out = t.type === 'EXPENSE';
    const currency = byId.get((out ? t.source_wallet_id : t.target_wallet_id) ?? '');
    if (!currency) return t;
    const amount = Math.abs(Number(out ? t.source_amount : t.target_amount));
    const fx = currency === 'IRT' ? 1 : history[currency].at(t.date_string) || tomanPerUnit(currency, rates);
    return fx > 0 && amount > 0 ? { ...t, amount_toman_at_time: amount * fx } : t;
  });
}
