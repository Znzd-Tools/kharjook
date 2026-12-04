/**
 * Morning summary (10:00 Tehran): one short message instead of a long report
 * plus a separate "prices updated" message. Pure, so it is unit-tested.
 */
import { formatMoney } from '@/design-system/lib/format';

export interface MorningSummaryInput {
  /** e.g. «شنبه ۱۵ آذر». */
  dateLabel: string;
  showToman: boolean;
  showUsd: boolean;
  worth: { toman: number; usd: number; usdChangePct: number | null };
  yesterday: { expenseCount: number; expenseToman: number; expenseUsd: number };
  month: { expenseToman: number; expenseUsd: number; incomeToman: number; incomeUsd: number };
  prices: { updated: number; usdRate: number; failed: string[] } | null;
  /** Unpaid checks, installments and subscriptions due in the next 7 days. */
  upcoming: { count: number; toman: number; nearest: { title: string; days: number } | null };
}

const fa = (n: number) => n.toLocaleString('fa-IR');
const pct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪`;

function money(toman: number, usd: number, i: MorningSummaryInput): string {
  const parts: string[] = [];
  if (i.showToman) parts.push(formatMoney(toman, { compact: true }).text);
  if (i.showUsd) parts.push(formatMoney(usd, { currency: 'USD', fractionDigits: 0 }).text);
  return parts.join(' · ');
}

const when = (d: number) => (d === 0 ? 'امروز' : d === 1 ? 'فردا' : `${fa(d)} روز دیگر`);

export function morningSummaryLines(i: MorningSummaryInput): string[] {
  const lines = [`☀️ خلاصه صبح · ${i.dateLabel}`];
  const change = i.worth.usdChangePct != null ? ` (دیروز ${pct(i.worth.usdChangePct)} دلاری)` : '';
  lines.push(`💰 دارایی: ${money(i.worth.toman, i.worth.usd, i)}${change}`);
  lines.push(
    i.yesterday.expenseCount > 0
      ? `🧾 دیروز: ${fa(i.yesterday.expenseCount)} هزینه · ${money(i.yesterday.expenseToman, i.yesterday.expenseUsd, i)}`
      : '🧾 دیروز: هزینه‌ای ثبت نشد'
  );
  lines.push(`🗓 این ماه: هزینه ${money(i.month.expenseToman, i.month.expenseUsd, i)} · درآمد ${money(i.month.incomeToman, i.month.incomeUsd, i)}`);
  if (i.upcoming.count > 0) {
    const n = i.upcoming.nearest ? ` · نزدیک‌ترین: ${i.upcoming.nearest.title} ${when(i.upcoming.nearest.days)}` : '';
    lines.push(`📌 ۷ روز آینده: ${fa(i.upcoming.count)} سررسید · ${formatMoney(i.upcoming.toman, { compact: true }).text}${n}`);
  }
  if (i.prices) {
    const usd = i.prices.usdRate > 0 ? ` · دلار ${formatMoney(i.prices.usdRate).text}` : '';
    const failed = i.prices.failed.length ? ` · ناموفق: ${i.prices.failed.join('، ')}` : '';
    lines.push(`💹 ${fa(i.prices.updated)} قیمت به‌روز شد${usd}${failed}`);
  }
  return lines;
}

/** Short push body: the three numbers that matter in the morning. */
export function morningSummaryPush(i: MorningSummaryInput): { title: string; body: string } {
  const parts = [`دارایی ${money(i.worth.toman, i.worth.usd, i)}`];
  if (i.worth.usdChangePct != null) parts.push(`${pct(i.worth.usdChangePct)} دلاری`);
  parts.push(i.yesterday.expenseCount > 0 ? `دیروز ${formatMoney(i.yesterday.expenseToman, { compact: true }).text} خرج` : 'دیروز بدون هزینه');
  if (i.upcoming.count > 0) parts.push(`${fa(i.upcoming.count)} سررسید تا ۷ روز`);
  return { title: `خلاصه صبح · ${i.dateLabel}`, body: parts.join(' · ') };
}
