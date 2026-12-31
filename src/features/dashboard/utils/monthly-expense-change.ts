import { cashKind } from '@/shared/utils/cash-kind';
import { formatJalaali, type JalaaliDate } from '@/shared/utils/jalali';
import { addIntervalDate } from '@/features/deadlines/utils/schedule';
import type { Category, Transaction } from '@/shared/types/domain';

// Compare month-to-date with the same part of last month. Rank by money,
// so a tiny purchase with a large percentage does not dominate the brief.
export function monthlyExpenseChange(rows: Transaction[], categories: Category[], today: JalaaliDate) {
  const start = { ...today, jd: 1 };
  const from = formatJalaali(start);
  const until = formatJalaali(today);
  const previousFrom = formatJalaali(addIntervalDate(start, -1, 'month'));
  const previousUntil = formatJalaali(addIntervalDate(today, -1, 'month'));
  const sums = new Map<string, { current: number; previous: number }>();
  for (const t of rows) {
    if (cashKind(t) !== 'expense' || !t.category_id || t.date_string < previousFrom || t.date_string > until) continue;
    const current = t.date_string >= from;
    if (!current && t.date_string > previousUntil) continue;
    if (t.amount_toman_at_time == null || !Number.isFinite(Number(t.amount_toman_at_time))) return null;
    const pair = sums.get(t.category_id) ?? { current: 0, previous: 0 };
    pair[current ? 'current' : 'previous'] += Number(t.amount_toman_at_time);
    sums.set(t.category_id, pair);
  }

  let largest = 0;
  let result: { name: string; pct: number } | null = null;
  for (const { id, name } of categories) {
    const pair = sums.get(id);
    if (!pair || pair.previous <= 0) continue;
    const delta = Math.abs(pair.current - pair.previous);
    const pct = Math.round((pair.current / pair.previous - 1) * 100);
    if (pct !== 0 && delta > largest) {
      largest = delta;
      result = { name, pct };
    }
  }
  return result;
}
