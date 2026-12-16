'use client';

import { useMemo } from 'react';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { useRateHistories } from '@/features/rates/hooks/use-rate-histories';
import { withLegacyAmounts } from '../utils/legacy-amounts';

export function useCashflowRows() {
  const { transactions, wallets, archivedWallets, currencyRates } = useData();
  const histories = useRateHistories();
  return useMemo(
    () => withLegacyAmounts(transactions, [...wallets, ...archivedWallets], currencyRates, histories),
    [transactions, wallets, archivedWallets, currencyRates, histories]
  );
}
