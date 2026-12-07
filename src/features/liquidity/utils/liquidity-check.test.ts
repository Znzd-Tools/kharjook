import { describe, expect, it } from 'vitest';
import {
  computeLiquidity,
  defaultIncomes,
  firstOfNextJalaaliMonth,
  lastFundingDayOnOrBefore,
  nextSalaryDate,
  prevSalaryDate,
  budgetCategoryIds,
  suggestDailyBudget,
  type ExpectedIncome,
  type LiquidityInput,
} from './liquidity-check';

const M = 1_000_000;
const wallet = (id: string, balance: number, currency = 'IRT') =>
  ({ id, name: `w-${id}`, currency, initial_balance: balance, archived_at: null }) as never;
const check = (id: string, due: string, amount: number, wallet_id: string | null) =>
  ({ id, title: `check-${id}`, status: 'pending', deleted_at: null, is_guarantee: false, amount, currency: 'IRT', due_date_string: due, wallet_id }) as never;
const loan = (id: string, wallet: string | null, extra: object = {}) =>
  ({ id, title: `loan-${id}`, currency: 'IRT', asset_id: null, deleted_at: null, default_wallet_id: wallet, ...extra }) as never;
const inst = (id: string, loan_id: string, due: string, amount: number, paid = 0) =>
  ({ id, loan_id, due_date_string: due, amount, paid_amount: paid, is_paid: false }) as never;
const tx = (o: object) =>
  ({ id: Math.random().toString(36), note: null, source_wallet_id: null, target_wallet_id: null, source_asset_id: null, target_asset_id: null, source_amount: null, target_amount: null, ...o }) as never;

const TODAY = '1405/09/15'; // 2026-12-06

describe('dates', () => {
  it('next salary = first of next Gregorian month + lag', () => {
    expect(nextSalaryDate(TODAY, 3)).toBe('1405/10/14'); // 2027-01-04
  });
  it('uses this month when today is before its arrival date', () => {
    expect(nextSalaryDate('1405/09/12', 3)).toBe('1405/09/13'); // today 2026-12-03, arrival 2026-12-04
  });
  it('last funding day on or before a date', () => {
    expect(lastFundingDayOnOrBefore('1405/10/20', 14)).toBe('1405/10/14');
    expect(lastFundingDayOnOrBefore('1405/10/12', 14)).toBe('1405/09/14');
    expect(lastFundingDayOnOrBefore('1405/10/14', 14)).toBe('1405/10/14');
  });
  it('salary day that started the current cycle', () => {
    expect(prevSalaryDate(TODAY, 3)).toBe('1405/09/13'); // 4 Dec
    expect(prevSalaryDate('1405/09/13', 3)).toBe('1405/09/13');
    expect(prevSalaryDate('1405/09/12', 3)).toBe('1405/08/13'); // 4 Nov
  });
  it('first of next Jalali month', () => {
    expect(firstOfNextJalaaliMonth(TODAY)).toBe('1405/10/01');
    expect(firstOfNextJalaaliMonth('1405/12/20')).toBe('1406/01/01');
  });
});

describe('acceptance: 15 Azar 1405', () => {
  const USDT = 'usdt';
  const incomes: ExpectedIncome[] = [
    { id: 'project', label: 'پروژه', currency: 'irt', amount: 22 * M, date: '1405/10/01', destination: 'daily' },
  ];
  const input: LiquidityInput = {
    today: TODAY,
    settings: { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 25 * M, bufferPercent: 1 },
    usdtPrice: 299_975,
    usdtAssetId: USDT,
    usdtHoldings: 1000,
    wallets: [wallet('inst', 66.43 * M), wallet('daily', 0.46 * M), wallet('miz', 0), wallet('mobl', 0), wallet('ready1', 30 * M), wallet('ready2', 30 * M), wallet('later', 0)],
    transactions: [tx({ type: 'INCOME', date_string: '1405/01/01', target_asset_id: USDT, target_amount: 1000 })],
    checks: [
      check('miz', '1405/09/20', 24.94 * M, 'miz'),
      check('mobl', '1405/10/04', 39.96 * M, 'mobl'),
      check('late', '1405/10/20', 50 * M, 'later'), // needed 18 Dey: outside
    ],
    loans: [loan('snap', 'inst'), loan('phone', 'inst'), loan('bank', 'inst'), loan('baajet', 'ready1'), loan('marriage', 'ready2'), loan('later', 'later'), loan('post', 'inst')],
    installments: [
      inst('1', 'snap', '1405/09/30', 17.63 * M),
      inst('2', 'phone', '1405/10/01', 16.22 * M),
      inst('3', 'bank', '1405/10/12', 4.7 * M),
      inst('4', 'baajet', '1405/09/17', 10 * M),
      inst('5', 'marriage', '1405/09/30', 12 * M),
      inst('6', 'later', '1405/10/20', 9 * M), // funding day 14 Dey: outside
      inst('7', 'post', '1405/10/14', 8 * M), // due on salary day: outside
    ],
    subscriptions: [],
    incomes,
  };
  const r = computeLiquidity(input);

  it('horizon', () => {
    expect(r.nextSalaryDate).toBe('1405/10/14');
    expect(r.horizonEnd).toBe('1405/10/13');
    expect(r.daysToSalary).toBe(29);
  });
  it('installments timeline and top-up (≈ 37.03 M)', () => {
    expect(r.timeline.map((t) => [t.date, Math.round(t.amount / 1e4) / 100])).toEqual([
      ['1405/09/18', 24.94],
      ['1405/09/30', 17.63],
      ['1405/10/01', 16.22],
      ['1405/10/02', 39.96],
      ['1405/10/12', 4.7],
    ]);
    expect(r.installmentsTopUp / M).toBeCloseTo(37.02, 1);
    expect(r.usdtForInstallments).toBe(125);
  });
  it('path after top-up: starts full, never below 0, lowest on the last big payment day', () => {
    expect(r.installmentsPath).toHaveLength(29);
    expect(r.installmentsPath[0]!.date).toBe(TODAY);
    expect(Math.min(...r.installmentsPath.map((p) => p.balance))).toBeGreaterThanOrEqual(-1);
    expect(r.installmentsLowest.balance).toBeCloseTo(0, 0);
    expect(r.installmentsLowest.date).toBe('1405/10/12');
    expect(r.installmentsPath.find((p) => p.date === '1405/09/18')!.events[0]!.title).toBe('انتقال به w-miz');
    expect(r.installmentsBalance / M).toBeCloseTo(66.43, 2);
    expect(r.dailyBalance / M).toBeCloseTo(0.46, 2);
  });
  it('daily top-up (≈ 24.54 M) and later reserve (≈ 3 M)', () => {
    expect(r.dailyTopUp / M).toBeCloseTo(24.54, 2);
    expect(r.usdtForDaily).toBe(83);
    expect(r.usdtToSell).toBe(208);
    expect(r.dailyReserveLater / M).toBeCloseTo(3 + (25 * 3) / 14, 5);
    expect(r.usdtReserveLater).toBe(29); // 27 Azar period (3 M after the project salary) + the last 3 days
  });
  it('daily periods are fixed from the salary day (13 Azar), not from today', () => {
    expect(r.cycleStart).toBe('1405/09/13');
    expect(r.period).toEqual({ start: '1405/09/13', end: '1405/09/26' });
    expect(r.cashOutDue).toBe(true);
    expect(r.nextCashOutDate).toBe('1405/09/27');
    expect(r.dailyPeriods.map((p) => [p.start, p.end])).toEqual([['1405/09/13', '1405/09/26'], ['1405/09/27', '1405/10/10'], ['1405/10/11', '1405/10/13']]);
    expect(r.dailyPeriods[0]!.need).toBeCloseTo(r.dailyTopUp, 5);
    expect(r.dailyPeriods[1]!.need / M).toBeCloseTo(3, 5); // the 22 M project salary lands inside it
    expect(r.dailyPeriods[2]!.need / M).toBeCloseTo((25 * 3) / 14, 5); // a short last period gets its days' share
    expect(r.installmentsNeeded / M).toBeCloseTo(66.43 + 37.02, 1);
    expect(r.dailyNeeded / M).toBeCloseTo(25, 2);
  });
  it('funded obligations get one line each and no transfer', () => {
    expect(r.funded.map((f) => f.title)).toEqual(['loan-baajet', 'loan-marriage']);
  });
  it('usdt free = balance − to sell − reserve', () => {
    expect(r.usdtFree).toBe(1000 - r.usdtToSell - r.usdtReserveLater);
    expect(r.warnings).toEqual([]);
  });
  it('no sale needed when the accounts are full', () => {
    const rich = computeLiquidity({ ...input, wallets: input.wallets.map((w) => ((w as { id: string }).id === 'inst' ? wallet('inst', 500 * M) : (w as { id: string }).id === 'daily' ? wallet('daily', 30 * M) : w)) });
    expect(rich.usdtToSell).toBe(0);
  });
});

describe('fixed cash-out days', () => {
  const s = { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 28 * M, bufferPercent: 0 };
  const base: LiquidityInput = {
    today: '1405/09/20', settings: s, usdtPrice: 300_000, usdtAssetId: 'usdt', usdtHoldings: 1000,
    wallets: [wallet('inst', 50 * M), wallet('daily', 10 * M)],
    transactions: [tx({ type: 'INCOME', date_string: '1405/01/01', target_asset_id: 'usdt', target_amount: 1000 })],
    checks: [], subscriptions: [], incomes: [], loans: [loan('l', 'inst')],
    installments: [inst('a', 'l', '1405/09/30', 50 * M)],
  };
  const done = { ...s, cashedOutPeriodStart: '1405/09/13' };

  it('before the cash-out is marked done, the period is still due', () => {
    const r = computeLiquidity(base);
    expect(r.cashOutDue).toBe(true);
    expect(r.dailyTopUp / M).toBeCloseTo(18, 5);
  });
  it('after the cash-out, spending more never asks for more USDT', () => {
    const a = computeLiquidity({ ...base, settings: done });
    const b = computeLiquidity({ ...base, settings: done, wallets: [wallet('inst', 50 * M), wallet('daily', 2 * M)] });
    expect(a.cashOutDue).toBe(false);
    expect(a.dailyTopUp).toBe(0);
    expect(a.transferToDaily).toBe(0);
    expect(a.usdtToSell).toBe(0);
    expect(b.usdtToSell).toBe(0);
    expect(a.nextCashOutDate).toBe('1405/09/27');
  });
  it('the pace shows overspending instead', () => {
    const r = computeLiquidity({ ...base, settings: done, wallets: [wallet('inst', 50 * M), wallet('daily', 2 * M)] });
    // 7 of 14 days left (20 to 26 Azar): the plan expects 14 M left, 2 M is left.
    expect(r.dailyPace.daysLeft).toBe(7);
    expect(r.dailyPace.expectedLeft / M).toBeCloseTo(14, 5);
    expect(r.dailyPace.over / M).toBeCloseTo(12, 5);
    expect(r.dailyPace.perDay / M).toBeCloseTo(2 / 7, 5);
    expect(computeLiquidity({ ...base, settings: done, wallets: [wallet('inst', 50 * M), wallet('daily', 20 * M)] }).dailyPace.over).toBe(0);
  });
  it('the installments account still asks at once when it cannot pay', () => {
    const r = computeLiquidity({ ...base, settings: done, wallets: [wallet('inst', 40 * M), wallet('daily', 10 * M)] });
    expect(r.cashOutDue).toBe(false);
    expect(r.installmentsTopUp / M).toBeCloseTo(10, 5);
    expect(r.usdtToSell).toBe(34);
  });
  it('the next period is due again on its start', () => {
    const r = computeLiquidity({ ...base, today: '1405/09/27', settings: done });
    expect(r.period.start).toBe('1405/09/27');
    expect(r.cashOutDue).toBe(true);
  });
});

describe('USDT is counted once', () => {
  const base: LiquidityInput = {
    today: TODAY,
    settings: { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 0, bufferPercent: 0 },
    usdtPrice: 300_000,
    usdtAssetId: 'usdt',
    usdtHoldings: 500,
    wallets: [wallet('inst', 0), wallet('daily', 0)],
    transactions: [
      tx({ type: 'INCOME', date_string: '1405/01/01', target_asset_id: 'usdt', target_amount: 500 }),
      // Future-dated ledger rows: one inside the horizon, one after it.
      tx({ type: 'EXPENSE', date_string: '1405/09/25', source_asset_id: 'usdt', source_amount: 40 }),
      tx({ type: 'EXPENSE', date_string: '1405/10/20', source_asset_id: 'usdt', source_amount: 30 }),
    ],
    checks: [], subscriptions: [], incomes: [],
    loans: [loan('t', null, { asset_id: 'usdt' })],
    installments: [inst('a', 't', '1405/10/05', 25), inst('b', 't', '1405/11/05', 20)],
  };
  it('future ledger rows are already out of the holdings: only the later one is shown as debt', () => {
    const r = computeLiquidity(base);
    expect(r.usdtBalanceToday).toBe(500);
    expect(r.usdtDueInHorizon).toBe(25); // the loan installment only; the 40 row is in the holdings
    expect(r.usdtDebtAfter).toBe(30 + 20);
    expect(r.usdtFree).toBe(500 - 25);
  });
  it('a partly paid USDT installment counts only what is left', () => {
    const r = computeLiquidity({ ...base, installments: [inst('a', 't', '1405/10/05', 25, 10)] });
    expect(r.usdtDueInHorizon).toBe(15);
  });
  it('USDT incomes inside the horizon add to free USDT', () => {
    const r = computeLiquidity({ ...base, incomes: [{ id: 'm', label: 'm', currency: 'usdt', amount: 100, date: '1405/10/01', destination: 'usdt' }] });
    expect(r.usdtFree).toBe(500 + 100 - 25);
  });
});

describe('warnings', () => {
  const s = { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 0, bufferPercent: 0 };
  const base: LiquidityInput = {
    today: TODAY, settings: s, usdtPrice: 300_000, usdtAssetId: 'usdt', usdtHoldings: 0,
    wallets: [wallet('inst', 100 * M), wallet('daily', 0), wallet('usd', 100, 'USD')],
    transactions: [], checks: [], subscriptions: [], incomes: [], loans: [], installments: [],
  };
  it('installment without default wallet: counted from the installments account, one warning', () => {
    const r = computeLiquidity({ ...base, loans: [loan('x', null)], installments: [inst('1', 'x', '1405/09/20', 10 * M)] });
    expect(r.warnings).toEqual([{ kind: 'no-default-wallet', title: 'loan-x' }]);
    expect(r.timeline).toHaveLength(1);
    expect(r.timeline[0]!.via).toEqual({ kind: 'direct' });
  });
  it('foreign obligation with too little money: warns, never converts', () => {
    const c = { ...(check('f', '1405/09/25', 150, 'usd') as object), currency: 'USD' } as never;
    const r = computeLiquidity({ ...base, checks: [c] });
    expect(r.warnings).toEqual([{ kind: 'foreign-short', title: 'check-f', currency: 'USD', short: 50 }]);
    expect(r.installmentsTopUp).toBe(0);
  });
  it('negative free USDT warns', () => {
    const r = computeLiquidity({ ...base, checks: [check('c', '1405/09/25', 30_000_000, 'inst')], wallets: [wallet('inst', 0), wallet('daily', 0)] });
    expect(r.usdtToSell).toBeGreaterThan(0);
    expect(r.warnings.some((w) => w.kind === 'usdt-negative')).toBe(true);
  });
  it('obligations on the daily account raise its need, no timeline row', () => {
    const r = computeLiquidity({ ...base, settings: { ...s, dailyBudget14d: 10 * M }, checks: [check('d', '1405/09/25', 5 * M, 'daily')] });
    // The installments account holds 100 M and needs nothing: it pays the daily account, no USDT is sold.
    expect(r.transferToDaily + r.dailyTopUp).toBe(15 * M);
    expect(r.transferToDaily).toBe(15 * M);
    expect(r.usdtToSell).toBe(0);
    expect(r.timeline).toHaveLength(0);
  });
});

describe('spare money in the installments account goes to the daily account first', () => {
  const s = { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 20 * M, bufferPercent: 0 };
  const base: LiquidityInput = {
    today: TODAY, settings: s, usdtPrice: 300_000, usdtAssetId: 'usdt', usdtHoldings: 500,
    wallets: [wallet('inst', 119.08 * M), wallet('daily', 0.46 * M)],
    transactions: [tx({ type: 'INCOME', date_string: '1405/01/01', target_asset_id: 'usdt', target_amount: 500 })],
    checks: [], subscriptions: [], incomes: [],
    loans: [loan('l', 'inst')],
    installments: [inst('a', 'l', '1405/09/30', 99.5 * M)],
  };
  it('the whole daily need fits in the spare: move it, sell no USDT', () => {
    const r = computeLiquidity(base);
    expect(r.installmentsTopUp).toBe(0);
    expect(r.installmentsSpare / M).toBeCloseTo(19.58, 5);
    expect(r.transferToDaily / M).toBeCloseTo(19.54, 5);
    expect(r.dailyTopUp).toBeCloseTo(0, 5);
    expect(r.usdtForDaily).toBe(0);
    expect(r.usdtToSell).toBe(0);
    expect(r.installmentsNeeded / M).toBeCloseTo(99.5, 5);
    expect(r.dailyNeeded / M).toBeCloseTo(20, 5);
  });
  it('the path takes the transfer out today and never goes below 0', () => {
    const r = computeLiquidity(base);
    expect(r.installmentsPath[0]!.events.map((e) => e.title)).toContain('انتقال به حساب روزمره');
    expect(Math.min(...r.installmentsPath.map((p) => p.balance))).toBeGreaterThanOrEqual(-1);
    expect(r.installmentsLowest.balance / M).toBeCloseTo(0.04, 5);
  });
  it('a small spare covers part of the need; USDT covers the rest', () => {
    const r = computeLiquidity({ ...base, wallets: [wallet('inst', 109.5 * M), wallet('daily', 0.46 * M)] });
    expect(r.transferToDaily / M).toBeCloseTo(10, 5);
    expect(r.dailyTopUp / M).toBeCloseTo(9.54, 5);
    expect(r.usdtForDaily).toBe(32);
  });
  it('no spare when the installments account needs a top-up', () => {
    const r = computeLiquidity({ ...base, wallets: [wallet('inst', 90 * M), wallet('daily', 0.46 * M)] });
    expect(r.installmentsSpare).toBe(0);
    expect(r.transferToDaily).toBe(0);
    expect(r.installmentsTopUp / M).toBeCloseTo(9.5, 5);
    expect(r.dailyTopUp / M).toBeCloseTo(19.54, 5);
  });
});

describe('subscriptions', () => {
  it('repeats inside the horizon; those paid from another account follow the funding day', () => {
    const sub = { id: 's', platform: 'sub', amount: 1 * M, currency: 'IRT', interval_number: 1, interval_period: 'week', next_due_date_string: '1405/09/16', wallet_id: null, status: 'active', deleted_at: null } as never;
    const r = computeLiquidity({
      today: TODAY,
      settings: { installmentsWalletId: 'inst', dailyWalletId: 'daily', fundingDay: 14, chequeLeadDays: 2, salaryLagDays: 3, dailyBudget14d: 0, bufferPercent: 0 },
      usdtPrice: 300_000, usdtAssetId: null, usdtHoldings: 0, wallets: [wallet('inst', 0), wallet('daily', 0)],
      transactions: [], checks: [], loans: [], installments: [], subscriptions: [sub], incomes: [],
    });
    expect(r.timeline.map((t) => t.date)).toEqual(['1405/09/16', '1405/09/23', '1405/09/30', '1405/10/07']); // 14 Dey is the salary day: outside
  });
});

describe('default incomes and budget', () => {
  const categories = [
    { id: 'c1', name: 'اصلی', kind: 'income' },
    { id: 'c2', name: 'پروژه', kind: 'income' },
  ];
  it('main salary in USDT on the salary date, project salary in Toman on the 1st of next Jalali month', () => {
    const out = defaultIncomes({
      today: TODAY, nextSalary: '1405/10/14', usdtAssetId: 'usdt', categories,
      transactions: [
        { id: '1', type: 'INCOME', date_string: '1405/08/14', category_id: 'c1', target_amount: 800, target_asset_id: 'usdt', target_wallet_id: null },
        { id: '2', type: 'INCOME', date_string: '1405/09/14', category_id: 'c1', target_amount: 850, target_asset_id: 'usdt', target_wallet_id: null },
        { id: '3', type: 'INCOME', date_string: '1405/09/01', category_id: 'c2', target_amount: 22 * M, target_asset_id: null, target_wallet_id: 'daily' },
        { id: '4', type: 'INCOME', date_string: '1404/01/01', category_id: 'c2', target_amount: 5, target_asset_id: null, target_wallet_id: 'daily' },
      ],
    });
    expect(out).toEqual([
      { id: 'main', label: 'حقوق اصلی', currency: 'usdt', amount: 850, date: '1405/10/14', destination: 'usdt' },
      { id: 'project', label: 'حقوق پروژه', currency: 'irt', amount: 22 * M, date: '1405/10/01', destination: 'daily' },
    ]);
  });
  it('budget categories: the eight day-to-day groups with everything under them', () => {
    const cats = [
      { id: 'f', name: 'خوراک', kind: 'expense', parent_id: null },
      { id: 'f1', name: 'غذا', kind: 'expense', parent_id: 'f' },
      { id: 'h', name: 'خانه', kind: 'expense', parent_id: null },
      { id: 'h1', name: 'اجاره', kind: 'expense', parent_id: 'h' },
      { id: 'r', name: 'رفت‌وآمد', kind: 'expense', parent_id: null },
      { id: 'r1', name: 'تاکسی آنلاین', kind: 'expense', parent_id: 'r' },
      { id: 'g', name: 'هدیه و مناسبت', kind: 'expense', parent_id: null },
      { id: 'g1', name: 'هدیه', kind: 'expense', parent_id: 'g' },
      { id: 't', name: 'سفر', kind: 'expense', parent_id: null },
      { id: 's', name: 'اشتراک‌ها', kind: 'expense', parent_id: null },
      { id: 'ig', name: 'خوراک', kind: 'income', parent_id: null }, // income: untouched
    ];
    expect([...budgetCategoryIds(cats)].sort()).toEqual(['f', 'f1', 'h', 'h1', 'r', 'r1']);
  });
  describe('daily budget suggestion', () => {
    // 6 rows of 9 M over 3 months (1405/06/15 … 1405/09/15 = 93 days)
    const row = (id: string, date_string: string, amount: number, category_id: string | null = 'food') =>
      ({ id, type: 'EXPENSE' as const, date_string, source_wallet_id: 'daily', source_amount: amount, category_id });
    const rows = [
      row('a', '1405/06/20', 9 * M), row('b', '1405/07/10', 9 * M), row('c', '1405/07/30', 9 * M),
      row('d', '1405/08/15', 9 * M), row('e', '1405/09/05', 9 * M), row('f', '1405/09/10', 9 * M),
    ];
    const base = { today: TODAY, dailyWalletId: 'daily', deadlineTxIds: new Set<string>(), categoryIds: new Set(['food']) };
    it('average over the whole 3-month window, per 14 days', () => {
      // first expense 1405/06/20 → 87 days (Jalali months 6 has 31, 7–9 have 30)
      expect(suggestDailyBudget({ ...base, transactions: rows })).toBe(Math.round((54 * M / 87) * 14));
    });
    it('too little data → null', () => {
      expect(suggestDailyBudget({ ...base, transactions: rows.slice(0, 2) })).toBeNull();
      expect(suggestDailyBudget({ ...base, transactions: [row('x', '1405/09/10', M), ...rows.slice(4)] })).toBeNull();
    });
    it('counts only budget categories and leaves out paid deadlines; the others still set the window start', () => {
      const withGift = [...rows, row('g', '1405/06/16', 100 * M, 'gift'), row('n', '1405/08/02', 7 * M, null), row('h', '1405/08/01', 4 * M)];
      const out = suggestDailyBudget({ ...base, transactions: withGift, deadlineTxIds: new Set(['h']) });
      expect(out).toBe(Math.round((54 * M / 91) * 14)); // window starts at the (excluded) 1405/06/16 row
    });
  });
});
