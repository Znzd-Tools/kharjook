'use client';

import { useMemo } from 'react';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { useRateHistories } from '@/features/rates/hooks/use-rate-histories';
import { walletRateNow } from '@/features/rates/utils/wallet-rate';
import { calculateAssetStats } from '@/shared/utils/calculate-asset-stats';
import { calculateWalletStats } from '@/shared/utils/calculate-wallet-balance';

/**
 * The portfolio now: its assets plus cash, in Toman. A wallet currency with
 * no saved rate uses the last known one; with none at all it is listed in
 * `missingRates` and not counted.
 */
export function usePortfolioValue() {
  const { assets, wallets, transactions, currencyRates } = useData();
  const { usdRate } = useUI();
  const histories = useRateHistories();
  return useMemo(() => {
    const assetsToman = assets
      .filter((a) => a.include_in_balance !== false)
      .reduce((s, a) => s + calculateAssetStats(a, transactions, 'TOMAN', usdRate).currentValueToman, 0);
    const missingRates = new Set<string>();
    let cashToman = 0;
    for (const w of wallets) {
      const balance = calculateWalletStats(w, transactions).balance;
      const { rate, source } = walletRateNow(w.currency, currencyRates, histories);
      if (balance !== 0 && source === 'missing') missingRates.add(w.currency);
      cashToman += balance * rate;
    }
    return { totalToman: assetsToman + cashToman, missingRates: [...missingRates] };
  }, [assets, wallets, transactions, currencyRates, usdRate, histories]);
}
