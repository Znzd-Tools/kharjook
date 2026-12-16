import { z } from 'zod';
import type { Wallet, Transaction, WalletSavingsPot, Subscription } from '@/shared/types/domain';
import { addDays, daysBetweenJalaali, formatJalaali, parseJalaali, type JalaaliDate } from '@/shared/utils/jalali';
import { walletBalanceThroughDate } from '@/shared/utils/calculate-wallet-balance';
import { nthIntervalDate } from '@/features/deadlines/utils/schedule';
import type { TimelineItem } from '@/features/deadlines/utils/timeline';
import { nextSalaryDate, type ExpectedIncome } from './liquidity-check';

export const planSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  start: z.string().refine((s) => !!parseJalaali(s)),
  amount: z.number().finite().positive(),
  interval: z.enum(['week', 'month', 'year']),
  income: z.boolean(),
  skipped: z.array(z.string()).optional(),
});
export type Plan = z.infer<typeof planSchema>;
export type ForecastEvent = {
  id: string;
  name: string;
  date: string;
  delta: number;
  note?: string;
  bookingId?: string;
  planId?: string;
  walletId?: string | null;
};
export type ForecastDay = { date: string; balance: number; events: ForecastEvent[]; shortages: string[] };

export function forecast(input: {
  today: JalaaliDate;
  wallets: Wallet[];
  transactions: Transaction[];
  pots: WalletSavingsPot[];
  timeline: TimelineItem[];
  subscriptions: Subscription[];
  lag: number;
  plans: Plan[];
  incomes: ExpectedIncome[];
  days?: number;
}) {
  const { today, wallets, transactions, pots, timeline, subscriptions, lag, plans, incomes } = input;
  const start = formatJalaali(today);
  const salary = nextSalaryDate(start, lag);
  const count = daysBetweenJalaali(today, parseJalaali(salary)!);
  const days = Math.max(input.days ?? 366, count + 1);
  const until = formatJalaali(addDays(today, days - 1));
  const cash = wallets.filter((w) => !w.archived_at && w.currency === 'IRT');
  const balances = new Map(cash.map((w) => [w.id, walletBalanceThroughDate(w, transactions, start)]));
  const opening = [...balances.values()].reduce((a, b) => a + b, 0);
  const reserved = pots.reduce(
    (n, p) => n + (!p.archived_at && balances.has(p.wallet_id) ? Number(p.current_amount) : 0),
    0
  );
  const events = new Map<string, ForecastEvent[]>();
  function push(event: ForecastEvent) {
    if (event.date > until || event.date < start) return;
    const group = events.get(event.date) ?? [];
    group.push(event);
    events.set(event.date, group);
  }
  for (const item of timeline) {
    const sub = item.kind === 'subscription' ? subscriptions.find((s) => s.id === item.id) : null;
    const anchor = parseJalaali(item.due);
    if (!anchor) continue;
    for (let i = 0; i < 10000; i++) {
      const due = sub ? formatJalaali(nthIntervalDate(anchor, sub.interval_number, sub.interval_period, i)) : item.due;
      if (due > until) break;
      const native = !item.assetId && item.currency === 'IRT';
      push({
        id: item.key + due,
        name: item.title,
        date: due < start ? start : due,
        walletId: item.walletId,
        delta: native ? -item.amount : 0,
        note: [due < start ? 'معوق از ' + due : '', !native ? 'غیرتومانی · خارج از مانده' : '']
          .filter(Boolean)
          .join(' · '),
      });
      if (!sub || !(sub.interval_number > 0)) break;
    }
  }
  for (const t of transactions) {
    if (t.date_string <= start || t.date_string > until) continue;
    for (const side of ['source', 'target'] as const) {
      const walletId = t[side === 'source' ? 'source_wallet_id' : 'target_wallet_id'];
      if (!walletId || !balances.has(walletId)) continue;
      const delta = side === 'source' ? -Number(t.source_amount) : Number(t.target_amount);
      push({
        id: t.id + side,
        bookingId: t.id,
        date: t.date_string,
        name: t.note || 'تراکنش ثبت‌شده',
        walletId,
        delta,
      });
    }
  }
  // Match only a dated, named booking of the same type and amount. Identical
  // payments can be separate commitments, so consume each booking once.
  const matches = new Map<string, number>();
  const bookingKey = (date: string, income: boolean, amount: number, note: string) =>
    JSON.stringify([date, income, amount, note.trim()]);
  for (const t of transactions) {
    if (t.date_string < start || !t.note || (t.type !== 'INCOME' && t.type !== 'EXPENSE')) continue;
    const income = t.type === 'INCOME';
    if (!balances.has((income ? t.target_wallet_id : t.source_wallet_id) ?? '')) continue;
    const key = bookingKey(t.date_string, income, Number(income ? t.target_amount : t.source_amount), t.note);
    matches.set(key, (matches.get(key) ?? 0) + 1);
  }
  for (const plan of plans) {
    const anchor = parseJalaali(plan.start);
    if (!anchor) continue;
    for (let i = 0; i < 10000; i++) {
      const date = formatJalaali(nthIntervalDate(anchor, 1, plan.interval, i));
      if (date > until) break;
      if (date < start || plan.skipped?.includes(date)) continue;
      const key = bookingKey(date, plan.income, plan.amount, plan.name);
      const available = matches.get(key) ?? 0;
      if (available > 0) {
        matches.set(key, available - 1);
        continue;
      }
      push({
        id: plan.id + date,
        date,
        name: plan.name,
        delta: plan.amount * (plan.income ? 1 : -1),
        planId: plan.id,
        note: 'برنامه دوره‌ای',
      });
    }
  }
  const main = incomes.find((i) => i.id === 'main');
  for (let date = salary; date <= until; date = nextSalaryDate(date, lag)) {
    const amount = main?.currency === 'irt' ? main.amount : 0;
    const booked = amount > 0 && events.get(date)?.some((e) => e.delta === amount);
    if (!booked)
      push({
        id: 'salary' + date,
        date,
        name: 'حقوق اصلی',
        delta: amount,
        note: main?.currency === 'usdt' ? 'تتر · خارج از مانده' : amount ? 'برآورد از آخرین حقوق' : 'تاریخ مورد انتظار',
      });
  }
  for (const income of incomes) {
    if (income.id === 'main') continue;
    const anchor = parseJalaali(income.date);
    if (!anchor) continue;
    for (let i = 0; i < 24; i++) {
      const date = formatJalaali(nthIntervalDate(anchor, 1, 'month', i));
      if (date > until) break;
      const delta = income.currency === 'irt' ? income.amount : 0;
      if (date > start && !(delta && events.get(date)?.some((e) => e.delta === delta))) {
        push({
          id: 'income' + income.id + date,
          date,
          name: income.label,
          delta,
          note: delta ? 'درآمد مورد انتظار' : 'تتر · خارج از مانده',
        });
      }
      if (income.id !== 'project') break;
    }
  }
  let balance = opening;
  let obligations = 0;
  const calendar: ForecastDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = formatJalaali(addDays(today, i));
    const entries = events.get(date) ?? [];
    const shortages = new Set<string>();
    for (const e of entries) {
      balance += e.delta;
      if (e.walletId && balances.has(e.walletId)) balances.set(e.walletId, balances.get(e.walletId)! + e.delta);
    }
    for (const w of cash) {
      if (balances.get(w.id)! < 0 && entries.some((e) => e.walletId === w.id && e.delta < 0)) shortages.add(w.name);
    }
    if (date < salary) {
      // Transfers between two liquid accounts have no effect on available money.
      const booked = new Map<string, number>();
      for (const e of entries) {
        if (e.bookingId) {
          const id = e.bookingId;
          booked.set(id, (booked.get(id) ?? 0) + e.delta);
        } else obligations += Math.max(0, -e.delta);
      }
      for (const net of booked.values()) obligations += Math.max(0, -net);
    }
    calendar.push({ date, events: entries, balance, shortages: [...shortages] });
  }
  const free = opening - reserved - obligations;
  return {
    opening,
    reserved,
    salary,
    count,
    obligations,
    free,
    daily: Math.floor(Math.max(0, free) / Math.max(count, 1)),
    calendar,
  };
}

export function savingsPace(target: number, current: number, due: JalaaliDate, today: JalaaliDate) {
  const left = Math.max(0, target - current);
  const expired = daysBetweenJalaali(today, due) < 0;
  const months = Math.max(1, (due.jy - today.jy) * 12 + due.jm - today.jm + Number(due.jd > today.jd));
  return { left, expired, monthly: left / months };
}
