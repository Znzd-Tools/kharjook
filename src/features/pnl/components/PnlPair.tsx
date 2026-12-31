'use client';

import { Amount, Delta } from '@/design-system';
import type { PnlPart } from '@/features/reports/utils/asset-pnl';

/**
 * Profit in Toman and in USD side by side, always both: with inflation a
 * Toman gain can be a dollar loss. `percent` only where it has a clear base.
 */
export function PnlPair({ value, percent }: { value: PnlPart; percent?: { toman: number | null; usd: number | null } }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="flex flex-col items-start gap-1 rounded-card bg-panel p-4">
        <span className="text-caption text-fg-subtle">تومان</span>
        <Amount value={value.toman} size="lg" tone="auto" signed short />
        {percent?.toman != null && <Delta value={percent.toman} />}
      </div>
      <div className="flex flex-col items-start gap-1 rounded-card bg-panel p-4">
        <span className="text-caption text-fg-subtle">دلار</span>
        <Amount value={value.usd} currency="USD" fractionDigits={0} size="lg" tone="auto" signed hideUnit />
        {percent?.usd != null && <Delta value={percent.usd} />}
      </div>
    </div>
  );
}
