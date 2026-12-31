'use client';

import { cashKind } from '@/shared/utils/cash-kind';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/shared/lib/supabase/client';
import type { WalletSavingsPot } from '@/shared/types/domain';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { buildTimeline } from '@/features/deadlines/utils/timeline';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { defaultIncomes, nextSalaryDate, type ExpectedIncome } from '../utils/liquidity-check';
import { forecast } from '../utils/forecast';
import type { StoredLiquiditySettings } from './use-liquidity-settings';

export function useForecast(
  settings: StoredLiquiditySettings & { salaryLagDays: number },
  expected?: ExpectedIncome[],
  days = 45
) {
  const {
    wallets,
    transactions,
    checks,
    activeSubscriptions,
    upcomingDeadlines,
    assets,
    categories,
    isDataSettled,
    dataFetchError,
  } = useData();
  const [pots, setPots] = useState<WalletSavingsPot[] | null>(null);
  const [error, setError] = useState(false);
  const today = useMemo(() => todayJalaali(), []);
  useEffect(() => {
    let active = true;
    void supabase
      .from('wallet_savings_pots')
      .select('*')
      .is('archived_at', null)
      .then((res) => {
        if (!active) return;
        setError(!!res.error);
        setPots(res.error ? null : ((res.data ?? []) as WalletSavingsPot[]));
      });
    return () => {
      active = false;
    };
  }, [wallets]);

  const result = useMemo(() => {
    if (!isDataSettled || !pots || dataFetchError) return null;
    const start = formatJalaali(today);
    const incomes =
      expected ??
      defaultIncomes({
        today: start,
        nextSalary: nextSalaryDate(start, settings.salaryLagDays),
        transactions: transactions.filter(
          (t) =>
            cashKind(t) === 'income' &&
            (t.target_asset_id
              ? assets.some(
                  (a) =>
                    a.id === t.target_asset_id &&
                    (a.price_source_id === 'abantether.usdt' || a.unit.toUpperCase() === 'USDT')
                )
              : wallets.some((w) => w.id === t.target_wallet_id && w.currency === 'IRT'))
        ),
        categories,
        usdtAssetId:
          assets.find((a) => a.price_source_id === 'abantether.usdt' || a.unit.toUpperCase() === 'USDT')?.id ?? null,
      });
    const timeline = buildTimeline(
      { checks, subscriptions: activeSubscriptions, installments: upcomingDeadlines },
      today
    );
    return forecast({
      today,
      wallets,
      transactions,
      pots,
      timeline,
      subscriptions: activeSubscriptions,
      lag: settings.salaryLagDays,
      plans: settings.plans ?? [],
      incomes,
      days,
    });
  }, [
    isDataSettled,
    pots,
    dataFetchError,
    today,
    wallets,
    transactions,
    checks,
    activeSubscriptions,
    upcomingDeadlines,
    assets,
    categories,
    expected,
    settings,
    days,
  ]);
  return { result, error: error || dataFetchError, today, pots };
}
