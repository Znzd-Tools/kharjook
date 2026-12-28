import type { Asset, CurrencyMode, Transaction } from '@/shared/types/domain';
import { calculateAssetStats, type TradeBasis } from '@/shared/utils/calculate-asset-stats';
import { daysBetweenJalaali, parseJalaali } from '@/shared/utils/jalali';

function change(units: number, from: number, to: number) {
  if (!(units > 0 && from > 0 && to > 0)) return null;
  const diff = Math.abs(to - from) < from * 1e-12 ? 0 : to - from;
  return { value: units * diff, percent: (diff / from) * 100 };
}

export function annualized(percent: number, days: number) {
  if (days < 30) return null;
  const result = Math.expm1(Math.log1p(percent / 100) * (365 / days)) * 100;
  return Number.isFinite(result) ? result : null;
}

function performanceFor(
  { tx, amount, priceToman, priceUsd, held, avgToman, avgUsd }: TradeBasis,
  currentToman: number,
  currentUsd: number,
  today: ReturnType<typeof parseJalaali>
) {
  const date = parseJalaali(tx.date_string);
  const days = today && date ? daysBetweenJalaali(date, today) : null;
  const holding = {
    TOMAN: change(amount, priceToman, currentToman),
    USD: change(amount, priceUsd, currentUsd),
  };
  const sale = tx.type === 'SELL';
  const sold = Math.min(held, amount);
  return {
    days,
    sale,
    partial: sale && sold < amount * (1 - 1e-9),
    holding,
    result: sale ? {
      TOMAN: change(sold, avgToman, priceToman),
      USD: change(sold, avgUsd, priceUsd),
    } : holding,
  };
}

export type TradePerformance = ReturnType<typeof performanceFor>;

export function assetTradeHistory(
  asset: Asset, transactions: Transaction[], mode: CurrencyMode, usdRate: number, todayStr: string
) {
  const trades: TradeBasis[] = [];
  const stats = calculateAssetStats(asset, transactions, mode, usdRate, (trade) => trades.push(trade));
  const today = parseJalaali(todayStr);
  const performance = new Map<string, TradePerformance>();
  for (const trade of trades) {
    performance.set(trade.tx.id, performanceFor(trade, stats.currentPriceToman, stats.currentPriceUsd, today));
  }
  return { stats, performance };
}
