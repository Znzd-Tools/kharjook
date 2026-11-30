/**
 * Sell targets: dollar only. Pure, tested.
 *  - price_above: USD price ≥ value
 *  - profit_pct:  active profit in USD ≥ value %
 *  - price_below: USD price ≤ value            (stop loss)
 *  - loss_pct:    active loss in USD ≥ value % (stop loss)
 */
export type SellTargetKind = 'price_above' | 'profit_pct' | 'price_below' | 'loss_pct';

export interface SellTarget {
  id: string;
  user_id: string;
  asset_id: string;
  kind: SellTargetKind;
  value: number;
  note: string | null;
  armed: boolean;
  triggered_at: string | null;
  created_at: string;
  updated_at: string;
}

export const SELL_KIND_LABEL: Record<SellTargetKind, string> = {
  price_above: 'قیمت دلاری بالای',
  profit_pct: 'سود دلاری بالای',
  price_below: 'حد ضرر: قیمت دلاری زیر',
  loss_pct: 'حد ضرر: زیان دلاری بیش از',
};

export const isStopLoss = (k: SellTargetKind) => k === 'price_below' || k === 'loss_pct';
export const isPercent = (k: SellTargetKind) => k === 'profit_pct' || k === 'loss_pct';

/** Move back needed before a fired target warns again (avoids daily repeats). */
export const REARM_GAP = 0.03;

export interface Market {
  /** USD price now; null when unknown. */
  priceUsd: number | null;
  /** Active (open position) profit in USD, percent of its USD cost; null when no cost. */
  profitPctUsd: number | null;
}

/** Active profit % in dollars from the P&L engine's active part. */
export function activeProfitPctUsd(active: { value: { usd: number }; cost: { usd: number }; available: boolean }): number | null {
  if (!active.available || !(active.cost.usd > 0)) return null;
  return (active.value.usd / active.cost.usd) * 100;
}

/** The number a target compares (price or %), or null when unknown. */
export function currentOf(kind: SellTargetKind, m: Market): number | null {
  return kind === 'price_above' || kind === 'price_below' ? m.priceUsd : m.profitPctUsd;
}

/** Is the target reached now? */
export function isReached(kind: SellTargetKind, value: number, m: Market): boolean {
  const c = currentOf(kind, m);
  if (c == null) return false;
  switch (kind) {
    case 'price_above':
      return c >= value;
    case 'profit_pct':
      return c >= value;
    case 'price_below':
      return c <= value;
    case 'loss_pct':
      return c <= -value;
  }
}

/** For a fired target: has the value moved back enough to warn again later? */
export function canRearm(kind: SellTargetKind, value: number, m: Market): boolean {
  const c = currentOf(kind, m);
  if (c == null) return false;
  switch (kind) {
    case 'price_above':
      return c < value * (1 - REARM_GAP);
    case 'price_below':
      return c > value * (1 + REARM_GAP);
    case 'profit_pct':
      return c < value - REARM_GAP * 100;
    case 'loss_pct':
      return c > -value + REARM_GAP * 100;
  }
}

/** What the job does with one target: warn, arm again, or nothing. */
export function decide(t: Pick<SellTarget, 'kind' | 'value' | 'armed'>, m: Market, holding: number): 'warn' | 'rearm' | 'none' {
  if (!(holding > 0)) return 'none';
  if (t.armed) return isReached(t.kind, Number(t.value), m) ? 'warn' : 'none';
  return canRearm(t.kind, Number(t.value), m) ? 'rearm' : 'none';
}

/** Progress toward the target, 0..1 (for the bar on the asset page). */
export function progressOf(kind: SellTargetKind, value: number, m: Market): number | null {
  const c = currentOf(kind, m);
  if (c == null) return null;
  if (kind === 'price_above') return Math.max(0, Math.min(1, c / value));
  if (kind === 'profit_pct') return Math.max(0, Math.min(1, c / value));
  if (kind === 'price_below') return c <= value ? 1 : Math.max(0, Math.min(1, value / c));
  return Math.max(0, Math.min(1, -c / value));
}

const fa = (n: number, d = 2) => n.toLocaleString('fa-IR', { maximumFractionDigits: d });
export const formatTargetValue = (kind: SellTargetKind, v: number) => (isPercent(kind) ? `${fa(v, 1)}٪` : `${fa(v)} دلار`);
export const formatCurrent = (kind: SellTargetKind, m: Market) => {
  const c = currentOf(kind, m);
  if (c == null) return '—';
  return isPercent(kind) ? `${c >= 0 ? '+' : '−'}${fa(Math.abs(c), 1)}٪` : `${fa(c)} دلار`;
};
