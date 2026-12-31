'use client';

import { useMemo } from 'react';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { moneyRate } from '@/features/money-plan/utils/money-rate';
import { rankEndpoints } from '@/features/transactions/utils/usage-stats';
import { calculateWalletStats } from '@/shared/utils/calculate-wallet-balance';
import { todayJalaali } from '@/shared/utils/jalali';
import { groupByDay, shortages } from '../utils/payment-list';
import { buildTimeline, type TimelineItem } from '../utils/timeline';
import { useSettleDeadline } from './use-settle-deadline';

/** Every payment to come, the wallet it is paid from, and one-tap pay. Shared by Home and برنامه. */
export function usePayments() {
  const { checks, activeSubscriptions, upcomingDeadlines, wallets, transactions, currencyRates } = useData();
  const { usdRate } = useUI();
  const today = useMemo(() => todayJalaali(), []);
  const { pay, payAll, busyKey } = useSettleDeadline();

  const items = useMemo(
    () => buildTimeline({ checks, subscriptions: activeSubscriptions, installments: upcomingDeadlines }, today),
    [checks, activeSubscriptions, upcomingDeadlines, today]
  );
  const defaultWallet = useMemo(
    () => rankEndpoints(transactions, 'EXPENSE', 'source', ['wallet'])[0]?.id ?? wallets[0]?.id ?? null,
    [transactions, wallets]
  );

  const view = useMemo(() => {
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
      days: groupByDay(items),
    };
  }, [items, wallets, transactions, currencyRates, usdRate, defaultWallet]);

  return { ...view, items, today, pay, payAll, busyKey };
}

export type Payments = ReturnType<typeof usePayments>;
