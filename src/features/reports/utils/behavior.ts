import { addDays, formatJalaali, type JalaaliDate } from '@/shared/utils/jalali';
import { addIntervalDate } from '@/features/deadlines/utils/schedule';
import type { Category, Transaction } from '@/shared/types/domain';

export function behavior(rows: Transaction[], categories: Category[], today: JalaaliDate, monthly = false) {
  const start = monthly ? { ...today, jd: 1 } : addDays(today, -6);
  const prev = monthly ? addIntervalDate(start, -1, 'month') : addDays(start, -7);
  const from = formatJalaali(start),
    until = formatJalaali(today);
  const before = formatJalaali(prev);
  const priorEnd = formatJalaali(monthly ? addIntervalDate(today, -1, 'month') : addDays(start, -1));
  const sums = new Map<string, { name: string; now: number; previous: number }>();
  let total = 0,
    previous = 0,
    count = 0,
    missing = 0;
  const daily = new Map<string, number>();
  for (const t of rows) {
    if (t.type !== 'EXPENSE' || t.date_string < before || t.date_string > until) continue;
    const current = t.date_string >= from;
    if (!current && t.date_string > priorEnd) continue;
    if (t.amount_toman_at_time == null) {
      missing++;
      continue;
    }
    const value = Number(t.amount_toman_at_time);
    const key = t.category_id ?? '';
    const c = sums.get(key) ?? { name: categories.find((x) => x.id === key)?.name ?? 'بدون دسته', now: 0, previous: 0 };
    if (current) {
      total += value;
      count++;
      c.now += value;
      daily.set(t.date_string, (daily.get(t.date_string) ?? 0) + value);
    } else {
      previous += value;
      c.previous += value;
    }
    sums.set(key, c);
  }
  const changes = [...sums]
    .map(([id, c]) => ({
      id,
      ...c,
      delta: c.now - c.previous,
      pct: c.previous > 0 ? Math.round((c.now / c.previous - 1) * 100) : null,
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { from, until, before, priorEnd, changes, total, previous, count, missing, daily };
}
