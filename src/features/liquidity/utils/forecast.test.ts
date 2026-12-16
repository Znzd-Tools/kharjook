import { expect, it } from 'vitest';
import type { Wallet, WalletSavingsPot, Subscription } from '@/shared/types/domain';
import { makeTx } from '@/test/fixtures';
import { forecast, savingsPace } from './forecast';
import type { TimelineItem } from '@/features/deadlines/utils/timeline';
import { parseJalaali } from '@/shared/utils/jalali';
import { withLegacyAmounts } from '@/features/dashboard/utils/legacy-amounts';
import { buildRateHistories } from '@/shared/utils/rate-history';
import { buildCapStatuses } from '@/features/categories/utils/category-spending-caps';

const today = parseJalaali('1405/09/25')!;
const wallets = [
  { id: 'a', currency: 'IRT', name: 'ملت', initial_balance: 35000000 },
  { id: 'b', currency: 'IRT', name: 'بلو', initial_balance: 0 },
  { id: 'c', currency: 'USD', initial_balance: 5000 },
] as Wallet[];
const common = {
  wallets,
  today,
  pots: [{ wallet_id: 'a', current_amount: 6000000 }] as WalletSavingsPot[],
  transactions: [],
  timeline: [],
  subscriptions: [],
  incomes: [],
  lag: 3,
  plans: [],
  days: 42,
};
const item = {
  id: 'x',
  key: 'check:x',
  currency: 'IRT',
  kind: 'check',
  walletId: 'b',
  amount: 14000000,
  due: '1405/09/27',
} as TimelineItem;
it('deducts unpaid obligations through the eve of salary, counts each pot once and flags any short wallet', () => {
  const salary = forecast(common).salary;
  const r = forecast({ ...common, timeline: [item, { ...item, due: salary }, { ...item, currency: 'USD' }] });
  expect(r.free).toBe(15000000);
  expect(r.daily).toBe(Math.floor(r.free / r.count));
  expect(r.calendar[2]?.shortages).toEqual(['بلو']);
  expect(r.calendar[2]?.balance).toBe(21000000);
});
it('counts arrears, monthly renewals and scheduled outgoing cash, without spending a future income', () => {
  const r = forecast({
    ...common,
    timeline: [{ ...item, due: '1405/08/26', kind: 'subscription', amount: 200 }],
    subscriptions: [{ id: 'x', interval_number: 1, interval_period: 'month' }] as Subscription[],
    transactions: [
      makeTx({
        type: 'TRANSFER',
        date_string: '1405/09/27',
        source_wallet_id: 'a',
        target_wallet_id: 'b',
        source_amount: 100,
        target_amount: 100,
      }),
      makeTx({ type: 'INCOME', date_string: '1405/09/26', target_wallet_id: 'b', target_amount: 500 }),
    ],
    plans: [{ id: 'r', name: 'x', income: false, start: '1405/09/26', interval: 'month', amount: 100 }],
  });
  expect(r.obligations).toBe(500);
  expect(r.calendar[2]?.balance).toBe(35000000);
});
it('does not advise spending a shortfall and supports time-bound goals', () => {
  expect(forecast({ ...common, timeline: [{ ...item, amount: 40000000 }] }).daily).toBe(0);
  expect(savingsPace(1200, 200, { ...today, jm: 11 }, today).monthly).toBe(500);
  expect(savingsPace(10, 10, today, today).left).toBe(0);
  expect(savingsPace(10, 0, { ...today, jd: 10 }, today).expired).toBe(true);
});
it('counts a legacy wallet expense against the category cap without mutating the ledger', () => {
  const t = makeTx({
    type: 'EXPENSE',
    category_id: 'f',
    source_wallet_id: 'a',
    source_amount: 2760000,
    date_string: '1405/09/25',
  });
  const history = buildRateHistories({ transactions: [t], wallets, currencyRates: [], dailyPrices: [] });
  const transactions = withLegacyAmounts([t], wallets, [], history);
  expect(t.amount_toman_at_time).toBeNull();
  const result = buildCapStatuses({
    transactions,
    categories: [{ id: 'f', name: 'خوراک', kind: 'expense' } as never],
    period: { kind: 'month', start: today, end: today },
    caps: [{ category_id: 'f', monthly_limit_toman: 3000000 }],
  });
  expect(result[0]?.percent).toBeCloseTo(92);
});
it('does not reserve the same scheduled expense twice, or treat a projected project payment as available cash', () => {
  const r = forecast({
    ...common,
    transactions: [
      makeTx({ type: 'EXPENSE', note: 'کلاس', date_string: '1405/09/26', source_wallet_id: 'a', source_amount: 250 }),
    ],
    plans: [{ id: 'r', name: 'کلاس', income: false, start: '1405/09/26', interval: 'month', amount: 250 }],
    incomes: [
      { id: 'project', date: '1405/09/27', amount: 500, currency: 'irt', destination: 'daily', label: 'حقوق پروژه' },
    ],
  });
  expect(r.obligations).toBe(250);
  expect(r.calendar[1]?.events).toHaveLength(1);
  expect(r.calendar[2]?.balance).toBe(35000250);
});
