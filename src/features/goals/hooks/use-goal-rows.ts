'use client';

import { useMemo } from 'react';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { buildGoalDriftRows, sortGoalDriftRows } from '../utils/goal-drift-rows';

/** Goals with their value now, the farthest from its target first. With `assetId`: only goals (own or set) of that asset. */
export function useGoalRows(assetId?: string) {
  const { goals, assets, transactions } = useData();
  const { currencyMode, usdRate } = useUI();
  return useMemo(() => {
    const mine = assetId ? goals.filter((g) => g.asset_id === assetId || (g.asset_ids ?? []).includes(assetId)) : goals;
    return sortGoalDriftRows(buildGoalDriftRows({ goals: mine, assets, transactions, currencyMode, usdRate })).map((r) => {
      const goal = mine.find((g) => g.id === r.id);
      return { ...r, unit: assets.find((a) => a.id === goal?.asset_id)?.unit };
    });
  }, [goals, assets, transactions, currencyMode, usdRate, assetId]);
}
