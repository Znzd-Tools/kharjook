/**
 * Monthly review in dollars (sent on the 1st of each Jalali month, about
 * the month before). Pure, tested.
 */
import { JALALI_MONTHS, jalaaliMonthLength } from '@/shared/utils/jalali';

export interface ReviewSnapshot {
  date_string: string;
  total_usd: number;
  by_asset: Record<string, { qty: number; usd: number }>;
}

export interface MonthRange {
  label: string;
  start: string;
  end: string;
  /** Last day of the month before (wealth at the start). */
  before: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The Jalali month before (jy, jm), with its first/last day and the day before it. */
export function previousMonth(jy: number, jm: number): MonthRange {
  const pm = jm === 1 ? { jy: jy - 1, jm: 12 } : { jy, jm: jm - 1 };
  const bm = pm.jm === 1 ? { jy: pm.jy - 1, jm: 12 } : { jy: pm.jy, jm: pm.jm - 1 };
  return {
    label: `${JALALI_MONTHS[pm.jm - 1]} ${pm.jy.toLocaleString('fa-IR', { useGrouping: false })}`,
    start: `${pm.jy}/${pad(pm.jm)}/01`,
    end: `${pm.jy}/${pad(pm.jm)}/${pad(jalaaliMonthLength(pm.jy, pm.jm))}`,
    before: `${bm.jy}/${pad(bm.jm)}/${pad(jalaaliMonthLength(bm.jy, bm.jm))}`,
  };
}

/** Newest snapshot on or before `date`. */
export function snapshotAt(rows: ReviewSnapshot[], date: string): ReviewSnapshot | null {
  let best: ReviewSnapshot | null = null;
  for (const r of rows) if (r.date_string <= date && (!best || r.date_string > best.date_string)) best = r;
  return best;
}

export interface MonthlyReview {
  month: string;
  wealth: { from: number; to: number; pct: number | null } | null;
  spend: { usd: number; prevUsd: number | null; pct: number | null };
  best: { assetId: string; pct: number } | null;
  worst: { assetId: string; pct: number } | null;
}

/**
 * Wealth change from the snapshot at the end of the month before to the one
 * at the end of this month; spending in USD; best / worst asset by the
 * change of its USD price (value / quantity), so buys and sells do not count
 * as gains.
 */
export function buildMonthlyReview(input: {
  range: MonthRange;
  snapshots: ReviewSnapshot[];
  spendUsd: number;
  prevSpendUsd: number | null;
}): MonthlyReview {
  const { range, snapshots } = input;
  const a = snapshotAt(snapshots, range.before);
  const b = snapshotAt(snapshots, range.end);
  const wealth =
    a && b && b.date_string >= range.start
      ? { from: Number(a.total_usd), to: Number(b.total_usd), pct: Number(a.total_usd) > 0 ? ((Number(b.total_usd) - Number(a.total_usd)) / Number(a.total_usd)) * 100 : null }
      : null;

  const moves: { assetId: string; pct: number }[] = [];
  if (a && b) {
    for (const [id, end] of Object.entries(b.by_asset ?? {})) {
      const start = a.by_asset?.[id];
      if (!start || !(start.qty > 0) || !(end.qty > 0) || !(start.usd > 0)) continue;
      const p0 = start.usd / start.qty;
      const p1 = end.usd / end.qty;
      moves.push({ assetId: id, pct: ((p1 - p0) / p0) * 100 });
    }
  }
  moves.sort((x, y) => y.pct - x.pct);
  const best = moves[0] ?? null;
  const worst = moves.length > 1 ? moves[moves.length - 1]! : null;

  const prev = input.prevSpendUsd;
  return {
    month: range.label,
    wealth,
    spend: { usd: input.spendUsd, prevUsd: prev, pct: prev && prev > 0 ? ((input.spendUsd - prev) / prev) * 100 : null },
    best,
    worst: worst && best && worst.assetId !== best.assetId ? worst : null,
  };
}

const usd = (n: number) => `${Math.round(n).toLocaleString('fa-IR')} دلار`;
const pct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪`;

/** Message lines (Telegram); the first one is the title. */
export function reviewLines(r: MonthlyReview, assetName: (id: string) => string): string[] {
  const lines = [`🗓 مرور ماه ${r.month} (به دلار)`];
  if (r.wealth) lines.push(`💵 ثروت: ${usd(r.wealth.from)} ← ${usd(r.wealth.to)}${r.wealth.pct != null ? ` (${pct(r.wealth.pct)})` : ''}`);
  lines.push(`🧾 خرج ماه: ${usd(r.spend.usd)}${r.spend.pct != null ? ` (${pct(r.spend.pct)} نسبت به ماه قبل)` : ''}`);
  if (r.best) lines.push(`📈 بهترین: ${assetName(r.best.assetId)} ${pct(r.best.pct)}`);
  if (r.worst) lines.push(`📉 بدترین: ${assetName(r.worst.assetId)} ${pct(r.worst.pct)}`);
  return lines;
}
