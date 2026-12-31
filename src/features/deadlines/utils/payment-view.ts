import { moneyRate } from '@/features/money-plan/utils/money-rate';
import { rankEndpoints } from '@/features/transactions/utils/usage-stats';
import type { CurrencyRate, Transaction, Wallet } from '@/shared/types/domain';
import { calculateWalletStats } from '@/shared/utils/calculate-wallet-balance';
import { shortages } from './payment-list';
import type { TimelineItem } from './timeline';

/**
 * Which wallet pays each item, its Toman value and what the wallet lacks.
 * One source for the app and the Telegram message, so both say the same.
 */
export function buildPaymentView(
  items: TimelineItem[],
  book: { wallets: Wallet[]; transactions: Transaction[]; currencyRates: CurrencyRate[]; usdRate: number }
) {
  const { wallets, transactions, currencyRates, usdRate } = book;
  const defaultWallet = rankEndpoints(transactions, 'EXPENSE', 'source', ['wallet'])[0]?.id ?? wallets[0]?.id ?? null;
  const walletFor = (item: TimelineItem) => (item.assetId ? null : (item.walletId ?? defaultWallet));
  /** 0 for asset quantities and currencies without a rate. */
  const toToman = (item: TimelineItem) => (item.assetId ? 0 : item.amount * moneyRate(item.currency, currencyRates, usdRate));
  const balances = new Map<string, number>();
  for (const w of wallets) {
    const rate = moneyRate(w.currency, currencyRates, usdRate);
    if (rate > 0) balances.set(w.id, calculateWalletStats(w, transactions).balance * rate);
  }
  return {
    walletFor,
    toToman,
    walletName: (id: string | null) => wallets.find((w) => w.id === id)?.name ?? null,
    shortage: shortages(items, walletFor, balances, toToman),
  };
}
