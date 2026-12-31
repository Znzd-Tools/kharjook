'use client';

import { useMemo } from 'react';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { todayJalaali } from '@/shared/utils/jalali';
import { groupByDay } from '../utils/payment-list';
import { buildPaymentView } from '../utils/payment-view';
import { buildTimeline } from '../utils/timeline';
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
  const view = useMemo(
    () => ({ ...buildPaymentView(items, { wallets, transactions, currencyRates, usdRate }), days: groupByDay(items) }),
    [items, wallets, transactions, currencyRates, usdRate]
  );

  return { ...view, items, today, pay, payAll, busyKey };
}

export type Payments = ReturnType<typeof usePayments>;
