/**
 * Weekly calendar of fixed payments: loan installments, payable cheques and
 * subscriptions (no estimates). Pure, tested.
 */
import type { Subscription } from '@/shared/types/domain';
import { addDays, formatJalaali, parseJalaali, type JalaaliDate } from '@/shared/utils/jalali';
import { startOfWeek } from '@/shared/utils/period';
import { addIntervalDate } from './schedule';
import type { TimelineItem } from './timeline';

export interface CalendarItem extends TimelineItem {
  /** A later repeat of a subscription (not its saved next due date). */
  repeat: boolean;
  /** Due before today: shown on today. */
  overdue: boolean;
  toman: number;
  usd: number;
}

export interface CalendarDay {
  date: string;
  jd: JalaaliDate;
  items: CalendarItem[];
  toman: number;
  usd: number;
}

export interface CalendarWeek {
  start: string;
  end: string;
  days: CalendarDay[];
  toman: number;
  usd: number;
  byKind: Record<TimelineItem['kind'], number>;
}

/** Saturday of the week `offset` weeks from the week of `today`. */
export function weekStartOf(today: JalaaliDate, offset = 0): JalaaliDate {
  return addDays(startOfWeek(today), offset * 7);
}

/**
 * Add later repeats of every subscription up to `until` (inclusive). The
 * first one (its saved next due date) is already in `items`.
 */
export function withSubscriptionRepeats(items: TimelineItem[], subscriptions: Subscription[], until: string): (TimelineItem & { repeat: boolean })[] {
  const out: (TimelineItem & { repeat: boolean })[] = items.map((i) => ({ ...i, repeat: false }));
  for (const item of items) {
    if (item.kind !== 'subscription') continue;
    const s = subscriptions.find((x) => x.id === item.id);
    const first = parseJalaali(item.due);
    if (!s || !first || !(s.interval_number > 0)) continue;
    let d = addIntervalDate(first, s.interval_number, s.interval_period);
    for (let n = 0; n < 400 && formatJalaali(d) <= until; n++) {
      const due = formatJalaali(d);
      out.push({ ...item, key: `${item.key}@${due}`, due, repeat: true, partial: false });
      d = addIntervalDate(d, s.interval_number, s.interval_period);
    }
  }
  return out;
}

/**
 * The 7 days (Saturday … Friday) from `weekStart`. Items due before today
 * are put on today (only when today is in this week) and marked overdue.
 * `value` converts one item to Toman and USD.
 */
export function buildWeek(
  items: (TimelineItem & { repeat: boolean })[],
  weekStart: JalaaliDate,
  today: JalaaliDate,
  value: (item: TimelineItem) => { toman: number; usd: number }
): CalendarWeek {
  const todayStr = formatJalaali(today);
  const days: CalendarDay[] = Array.from({ length: 7 }, (_, i) => {
    const jd = addDays(weekStart, i);
    return { date: formatJalaali(jd), jd, items: [], toman: 0, usd: 0 };
  });
  const start = days[0]!.date;
  const end = days[6]!.date;
  const todayInWeek = todayStr >= start && todayStr <= end;
  const byKind: CalendarWeek['byKind'] = { check: 0, installment: 0, subscription: 0 };
  let toman = 0;
  let usd = 0;
  for (const it of items) {
    const overdue = it.due < todayStr;
    const date = overdue ? (todayInWeek ? todayStr : null) : it.due;
    if (!date || date < start || date > end) continue;
    const day = days.find((d) => d.date === date)!;
    const v = value(it);
    day.items.push({ ...it, overdue, toman: v.toman, usd: v.usd });
    day.toman += v.toman;
    day.usd += v.usd;
    byKind[it.kind] += v.toman;
    toman += v.toman;
    usd += v.usd;
  }
  for (const d of days) d.items.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.toman - a.toman);
  return { start, end, days, toman, usd, byKind };
}
