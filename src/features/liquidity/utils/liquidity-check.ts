/**
 * Liquidity check ("چک نقدینگی"). Pure, no I/O, read-only.
 *
 * Answers: how much USDT to sell, how much of it goes to the installments
 * account and how much to the daily account, and how much USDT is free until
 * the next salary. Account names are roles only (installments / daily);
 * wallets are matched by id.
 *
 * Cash-out days are fixed, like envelopes: the salary day and every 14 days
 * after it. On a cash-out day the daily account gets its period's budget; in
 * between, spending more never asks for more USDT. It only shows the pace.
 * The one exception: when the installments account cannot pay an obligation
 * before the salary, the top-up is asked for at once.
 */
import type {
  Asset,
  Check,
  Currency,
  Loan,
  LoanInstallment,
  Subscription,
  Transaction,
  Wallet,
} from '@/shared/types/domain';
import { installmentRemainingAmount } from '@/features/deadlines/utils/installment-remaining';
import { addIntervalDate } from '@/features/deadlines/utils/schedule';
import {
  addDays,
  daysBetweenJalaali,
  formatJalaali,
  jalaaliFromGregorian,
  jalaaliMonthLength,
  parseJalaali,
  toGregorianParts,
  type JalaaliDate,
} from '@/shared/utils/jalali';
import { walletBalanceThroughDate } from '@/shared/utils/calculate-wallet-balance';

/* -------------------------------- types -------------------------------- */

export type LiquiditySettings = {
  installmentsWalletId: string;
  dailyWalletId: string;
  /** Jalali day of month of the automatic monthly transfer to the other accounts. */
  fundingDay: number;
  /** A cheque is moved to its own account this many days before it is due. */
  chequeLeadDays: number;
  /** Days between the first of the Gregorian month and the salary arriving. */
  salaryLagDays: number;
  /** Toman: day-to-day spending for every 14 days. */
  dailyBudget14d: number;
  /** Margin for spread and USDT price moves. */
  bufferPercent: number;
  /**
   * Start (Jalali) of the latest 14-day period whose cash-out the user marked
   * as done. A period is due until this is on or after its start.
   */
  cashedOutPeriodStart?: string | null;
};

export const DEFAULT_LIQUIDITY_SETTINGS: Omit<LiquiditySettings, 'installmentsWalletId' | 'dailyWalletId' | 'dailyBudget14d'> = {
  fundingDay: 14,
  chequeLeadDays: 2,
  salaryLagDays: 3,
  bufferPercent: 1,
};

/** Where an expected income lands. */
export type IncomeDestination = 'usdt' | 'installments' | 'daily';

export type ExpectedIncome = {
  id: string;
  label: string;
  /** `usdt` amounts are USDT quantity, `irt` amounts are Toman. */
  currency: 'usdt' | 'irt';
  amount: number;
  /** Jalali `YYYY/MM/DD`. */
  date: string;
  destination: IncomeDestination;
};

export type LiquidityLoan = Pick<Loan, 'id' | 'title' | 'currency' | 'asset_id' | 'deleted_at'> & {
  /** Account that normally pays this loan's installments. */
  default_wallet_id?: string | null;
};

export type LiquidityInput = {
  /** Jalali `YYYY/MM/DD`. */
  today: string;
  settings: LiquiditySettings;
  /** Toman per 1 USDT. */
  usdtPrice: number;
  /** The USDT asset (null = none: every USDT number is 0). */
  usdtAssetId: string | null;
  /**
   * USDT the book shows now: every ledger row counted, future-dated rows too
   * (the same number as the asset page). Rows dated after today are already
   * taken out of it, so they must not be taken out a second time.
   */
  usdtHoldings: number;
  wallets: Wallet[];
  transactions: Transaction[];
  checks: Check[];
  loans: LiquidityLoan[];
  installments: LoanInstallment[];
  subscriptions: Subscription[];
  incomes: ExpectedIncome[];
  /** Asset names, only to name a non-USDT asset debt in a warning. */
  assets?: Pick<Asset, 'id' | 'name'>[];
};

export type ObligationKind = 'check' | 'installment' | 'subscription' | 'ledger';

type Obligation = {
  key: string;
  kind: ObligationKind;
  title: string;
  /** Jalali due date. */
  dueDate: string;
  amount: number;
  currency: Currency;
  /** Set when the amount is a quantity of this asset. */
  assetId: string | null;
  walletId: string | null;
};

export type TimelineRow = {
  key: string;
  /** Day the money must be in the installments account. */
  date: string;
  title: string;
  /** Toman. */
  amount: number;
  via: { kind: 'direct' } | { kind: 'transfer'; walletId: string };
};

export type FundedRow = {
  key: string;
  date: string;
  title: string;
  amount: number;
  walletId: string;
};

export type DailyPeriod = { start: string; end: string; need: number; usdt: number };

/** The current 14-day period of the daily account and how its spending goes. */
export type DailyPace = {
  /** Toman the period's budget allows (a short last period gets its days' share). */
  budget: number;
  /** Toman left in the daily account for day-to-day spending (balance − its own obligations). */
  left: number;
  /** Days from today to the period's end, today counted. */
  daysLeft: number;
  /** Toman per day if `left` is spread over `daysLeft`. */
  perDay: number;
  /** Toman the plan expects to be left today: the budget of the days still to come. */
  expectedLeft: number;
  /** Toman spent beyond the plan so far (0 when on or under plan). */
  over: number;
};

export type PathPoint = { date: string; balance: number; events: { title: string; delta: number }[] };

export type LiquidityWarning =
  | { kind: 'foreign-short'; title: string; currency: Currency; short: number }
  | { kind: 'foreign-no-wallet'; title: string; currency: Currency }
  | { kind: 'wallet-currency'; title: string }
  | { kind: 'other-asset'; title: string; assetName: string }
  | { kind: 'no-default-wallet'; title: string }
  | { kind: 'usdt-negative'; amount: number }
  | { kind: 'no-usdt-price' };

export type LiquidityResult = {
  today: string;
  /** Salary day that started the current cycle. */
  cycleStart: string;
  /** The current 14-day period of the daily account (anchored on `cycleStart`). */
  period: { start: string; end: string };
  /** True until the user marks this period's cash-out as done. */
  cashOutDue: boolean;
  /** Next fixed cash-out day: the next period's start, or the next salary. */
  nextCashOutDate: string;
  /** Pace of the current period's day-to-day spending. */
  dailyPace: DailyPace;
  nextSalaryDate: string;
  /** Whole days from today to `nextSalaryDate`. */
  daysToSalary: number;
  /** Last day whose spending is covered now (the day before the salary). */
  horizonEnd: string;

  installmentsTopUp: number;
  /**
   * Toman the installments account holds beyond what it needs until the
   * salary (its lowest point with no top-up). 0 when it needs a top-up.
   */
  installmentsSpare: number;
  /**
   * Toman to move today from the installments account to the daily account,
   * out of `installmentsSpare`. It comes before any USDT sale for the daily account.
   */
  transferToDaily: number;
  /** Toman to put in the daily account from USDT today (after `transferToDaily`). */
  dailyTopUp: number;
  /** Toman: daily budget for later 14-day periods inside the horizon. Not cashed today. */
  dailyReserveLater: number;

  usdtForInstallments: number;
  usdtForDaily: number;
  usdtToSell: number;
  usdtReserveLater: number;

  usdtBalanceToday: number;
  usdtDueInHorizon: number;
  usdtDebtAfter: number;
  usdtFree: number;

  /**
   * 14-day periods of day-to-day spending from the current one to the salary,
   * anchored on the salary day. `need` is the Toman to put in from USDT for
   * that period: for the current one, what is cashed now (0 once done); each
   * later one is cashed on its `start` (an estimate). The last one can be short.
   */
  dailyPeriods: DailyPeriod[];
  /**
   * Toman each account should hold today to get through its period. For the
   * installments account it is its real need (balance + top-up − spare); for
   * the daily account it is balance + what it gets today (transfer + top-up).
   */
  installmentsNeeded: number;
  dailyNeeded: number;
  /** Toman in each account now (balance through today). */
  installmentsBalance: number;
  dailyBalance: number;
  /**
   * Installments account day by day from today to `horizonEnd`, after today's
   * top-up. `events` are the items that move money that day.
   */
  installmentsPath: PathPoint[];
  /** Lowest point of `installmentsPath`. */
  installmentsLowest: { date: string; balance: number };
  /** Installments-account items in the horizon, by `date`. */
  timeline: TimelineRow[];
  /** Obligations whose own account already has the money. */
  funded: FundedRow[];
  warnings: LiquidityWarning[];
};

/* ------------------------------- helpers ------------------------------- */

const fmt = formatJalaali;
const parse = (s: string): JalaaliDate => {
  const d = parseJalaali(s);
  if (!d) throw new Error(`Invalid Jalali date: ${s}`);
  return d;
};
const dayDiff = (a: string, b: string) => daysBetweenJalaali(parse(a), parse(b));
const addDay = (s: string, n: number) => fmt(addDays(parse(s), n));
/** Epsilon so float noise never makes a zero amount look like a shortfall. */
const EPS = 1e-6;

/**
 * Next salary date: the first of the next Gregorian month + `lagDays`. If
 * today is still before this month's arrival date, that one is used.
 */
export function nextSalaryDate(today: string, lagDays: number): string {
  const { gy, gm } = toGregorianParts(parse(today));
  const thisMonth = fmt(addDays(jalaaliFromGregorian(gy, gm, 1), lagDays));
  if (today < thisMonth) return thisMonth;
  return fmt(addDays(jalaaliFromGregorian(gy, gm + 1, 1), lagDays));
}

/** Salary day that started the cycle `today` is in (the last arrival on or before today). */
export function prevSalaryDate(today: string, lagDays: number): string {
  const { gy, gm } = toGregorianParts(parse(today));
  const thisMonth = fmt(addDays(jalaaliFromGregorian(gy, gm, 1), lagDays));
  if (today >= thisMonth) return thisMonth;
  return fmt(addDays(jalaaliFromGregorian(gy, gm - 1, 1), lagDays));
}

/** First day of the next Jalali month. */
export function firstOfNextJalaaliMonth(today: string): string {
  const d = parse(today);
  const next = d.jm === 12 ? { jy: d.jy + 1, jm: 1, jd: 1 } : { jy: d.jy, jm: d.jm + 1, jd: 1 };
  return fmt(next);
}

/** Latest Jalali date with day-of-month `fundingDay` that is on or before `due`. */
export function lastFundingDayOnOrBefore(due: string, fundingDay: number): string {
  const d = parse(due);
  const make = (jy: number, jm: number): JalaaliDate => ({ jy, jm, jd: Math.min(fundingDay, jalaaliMonthLength(jy, jm)) });
  const thisMonth = make(d.jy, d.jm);
  if (fmt(thisMonth) <= due) return fmt(thisMonth);
  return fmt(d.jm === 1 ? make(d.jy - 1, 12) : make(d.jy, d.jm - 1));
}

const toTether = (toman: number, price: number, bufferPercent: number) =>
  toman > EPS && price > 0 ? Math.ceil(((toman / price) * (1 + bufferPercent / 100)) - EPS) : 0;

/* ------------------------------- main calc ------------------------------ */

export function computeLiquidity(input: LiquidityInput): LiquidityResult {
  const { today, settings, usdtPrice, usdtAssetId, wallets, transactions } = input;
  const salary = nextSalaryDate(today, settings.salaryLagDays);
  const horizonEnd = addDay(salary, -1);
  const cycleStart = prevSalaryDate(today, settings.salaryLagDays);
  // Fixed 14-day periods from the salary day; today is in period `curIdx`.
  const curIdx = Math.max(0, Math.floor(dayDiff(cycleStart, today) / 14));
  const periodBounds = (k: number) => {
    const start = addDay(cycleStart, 14 * k);
    const fullEnd = addDay(start, 13);
    return { start, end: fullEnd > horizonEnd ? horizonEnd : fullEnd };
  };
  const period = periodBounds(curIdx);
  const cashOutDue = !(settings.cashedOutPeriodStart && settings.cashedOutPeriodStart >= period.start);
  const nextPeriodStart = addDay(period.start, 14);
  const nextCashOutDate = nextPeriodStart <= horizonEnd ? nextPeriodStart : salary;
  const warnings: LiquidityWarning[] = [];
  if (!(usdtPrice > 0)) warnings.push({ kind: 'no-usdt-price' });

  const walletById = new Map(wallets.map((w) => [w.id, w]));
  const assetName = (id: string) => input.assets?.find((a) => a.id === id)?.name ?? '—';
  const instId = settings.installmentsWalletId;
  const dailyId = settings.dailyWalletId;
  const balanceOf = (walletId: string) => {
    const w = walletById.get(walletId);
    return w ? walletBalanceThroughDate(w, transactions, today) : 0;
  };

  /* ---- 1. collect unpaid obligations ---- */
  const obligations: Obligation[] = [];

  for (const c of input.checks) {
    if (c.status !== 'pending' || c.deleted_at || c.is_guarantee) continue;
    obligations.push({
      key: `check:${c.id}`, kind: 'check', title: c.title, dueDate: c.due_date_string,
      amount: Number(c.amount), currency: c.currency, assetId: null, walletId: c.wallet_id,
    });
  }

  const loanById = new Map(input.loans.map((l) => [l.id, l]));
  for (const i of input.installments) {
    const loan = loanById.get(i.loan_id);
    if (!loan || loan.deleted_at || i.is_paid) continue;
    const remaining = installmentRemainingAmount(i);
    if (!(remaining > 0)) continue;
    obligations.push({
      key: `installment:${i.id}`, kind: 'installment', title: loan.title, dueDate: i.due_date_string,
      amount: remaining, currency: loan.currency, assetId: loan.asset_id, walletId: loan.default_wallet_id ?? null,
    });
  }

  const subscriptionScanEnd = addDay(salary, 31);
  for (const s of input.subscriptions) {
    if (s.status !== 'active' || s.deleted_at) continue;
    const anchor = parseJalaali(s.next_due_date_string);
    if (!anchor) continue;
    for (let n = 0; n < 60; n++) {
      const due = fmt(n === 0 ? anchor : addIntervalDate(anchor, s.interval_number * n, s.interval_period));
      if (due > subscriptionScanEnd) break;
      obligations.push({
        key: `subscription:${s.id}:${due}`, kind: 'subscription', title: s.platform, dueDate: due,
        amount: Number(s.amount), currency: s.currency, assetId: null, walletId: s.wallet_id,
      });
    }
  }

  // Future-dated ledger rows that take USDT out. `usdtHoldings` already has
  // them taken out, so they only feed `usdtDebtAfter` (display); an unpaid
  // loan installment in USDT is a different record and is counted as due.
  if (usdtAssetId) {
    for (const tx of transactions) {
      if (tx.source_asset_id !== usdtAssetId || tx.date_string <= today) continue;
      const amount = Number(tx.source_amount) || 0;
      if (!(amount > 0)) continue;
      obligations.push({
        key: `ledger:${tx.id}`, kind: 'ledger', title: tx.note?.trim() || 'تراکنش تتری', dueDate: tx.date_string,
        amount, currency: 'IRT', assetId: usdtAssetId, walletId: null,
      });
    }
  }

  /* ---- 2. sort each obligation into its stream ---- */
  type TomanOb = Obligation & { wallet: string; neededOn: string };
  const tomanObs: TomanOb[] = [];
  let usdtDueInHorizon = 0;
  let usdtDebtAfter = 0;
  const foreign = new Map<string, { wallet: string | null; currency: Currency; total: number; title: string }>();

  for (const ob of obligations) {
    if (ob.assetId) {
      if (ob.assetId === usdtAssetId) {
        // A ledger row is already out of `usdtHoldings`: only its "after" part is shown.
        if (ob.dueDate <= horizonEnd) {
          if (ob.kind !== 'ledger') usdtDueInHorizon += ob.amount;
        } else usdtDebtAfter += ob.amount;
      } else if (ob.dueDate <= horizonEnd) {
        warnings.push({ kind: 'other-asset', title: ob.title, assetName: assetName(ob.assetId) });
      }
      continue;
    }

    if (!ob.walletId && ob.kind === 'installment' && ob.dueDate <= horizonEnd) {
      warnings.push({ kind: 'no-default-wallet', title: ob.title });
    }
    const wallet = ob.walletId && walletById.has(ob.walletId) ? ob.walletId : instId;
    const walletObj = walletById.get(wallet);

    const neededOn = (() => {
      let on: string;
      if (wallet === instId) on = ob.dueDate;
      else if (ob.kind === 'check') on = addDay(ob.dueDate, -settings.chequeLeadDays);
      else on = lastFundingDayOnOrBefore(ob.dueDate, settings.fundingDay);
      return on < today ? today : on;
    })();
    if (neededOn >= salary) continue;

    if (ob.currency !== 'IRT') {
      const k = `${wallet}:${ob.currency}`;
      const cur = foreign.get(k) ?? { wallet, currency: ob.currency, total: 0, title: ob.title };
      cur.total += ob.amount;
      foreign.set(k, cur);
      continue;
    }
    if (walletObj && walletObj.currency !== 'IRT') {
      warnings.push({ kind: 'wallet-currency', title: ob.title });
      continue;
    }
    tomanObs.push({ ...ob, wallet, neededOn });
  }

  // Foreign currency: warn only, never convert.
  for (const f of foreign.values()) {
    const w = f.wallet ? walletById.get(f.wallet) : undefined;
    if (!w || w.currency !== f.currency) {
      warnings.push({ kind: 'foreign-no-wallet', title: f.title, currency: f.currency });
      continue;
    }
    const short = f.total - balanceOf(w.id);
    if (short > EPS) warnings.push({ kind: 'foreign-short', title: f.title, currency: f.currency, short });
  }

  /* ---- 3. installments account ---- */
  const timeline: TimelineRow[] = [];
  const funded: FundedRow[] = [];
  const byWallet = new Map<string, TomanOb[]>();
  for (const ob of tomanObs) {
    if (ob.wallet === instId) {
      timeline.push({ key: ob.key, date: ob.neededOn, title: ob.title, amount: ob.amount, via: { kind: 'direct' } });
    } else {
      byWallet.set(ob.wallet, [...(byWallet.get(ob.wallet) ?? []), ob]);
    }
  }

  // The daily account pays its own obligations out of its top-up (see below).
  let dailyObligations = 0;
  for (const [walletId, obs] of byWallet) {
    if (walletId === dailyId) {
      dailyObligations += obs.reduce((s, o) => s + o.amount, 0);
      continue;
    }
    const total = obs.reduce((s, o) => s + o.amount, 0);
    const shortfall = Math.max(0, total - balanceOf(walletId));
    if (shortfall > EPS) {
      const first = [...obs].sort((a, b) => a.neededOn.localeCompare(b.neededOn))[0]!;
      timeline.push({
        key: `transfer:${walletId}`, date: first.neededOn, title: walletById.get(walletId)?.name ?? '—',
        amount: shortfall, via: { kind: 'transfer', walletId },
      });
    } else {
      for (const o of obs) funded.push({ key: o.key, date: o.dueDate, title: o.title, amount: o.amount, walletId });
    }
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  funded.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));

  const tomanIncomes = (dest: IncomeDestination) =>
    input.incomes.filter((i) => i.currency === 'irt' && i.destination === dest && i.amount > 0);

  // Day-by-day balance. Outflows first on a day: the safe order.
  type Ev = { date: string; delta: number; title: string };
  const events: Ev[] = [
    ...timeline.map((t) => ({
      date: t.date, delta: -t.amount,
      title: t.via.kind === 'transfer' ? `انتقال به ${t.title}` : t.title,
    })),
    ...tomanIncomes('installments').map((i) => ({ date: i.date < today ? today : i.date, delta: i.amount, title: i.label })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.delta - b.delta);
  let running = balanceOf(instId);
  let lowest = running;
  for (const e of events) {
    running += e.delta;
    if (running < lowest) lowest = running;
  }
  const installmentsTopUp = Math.max(0, -lowest);
  const installmentsSpare = Math.max(0, lowest);

  /* ---- 4. daily account: the current fixed period ---- */
  const budget = settings.dailyBudget14d;
  const dailyIncomes = tomanIncomes('daily');
  const incomeIn = (from: string, to: string) =>
    dailyIncomes.filter((i) => i.date >= from && i.date <= to).reduce((s, i) => s + i.amount, 0);
  const periodDays = dayDiff(period.start, period.end) + 1;
  const periodBudget = (budget * periodDays) / 14;
  const dailyLeft = balanceOf(dailyId) - dailyObligations;
  // Only on a cash-out (until marked done) does the daily account get money.
  const dailyNeedToday = cashOutDue ? Math.max(0, periodBudget - dailyLeft - incomeIn(today, period.end)) : 0;
  // Money already in the installments account beyond its own need is moved
  // first; only the rest is cashed from USDT.
  const transferToDaily = Math.min(installmentsSpare, dailyNeedToday);
  const dailyTopUp = dailyNeedToday - transferToDaily;
  if (transferToDaily > EPS) {
    events.push({ date: today, delta: -transferToDaily, title: 'انتقال به حساب روزمره' });
    events.sort((a, b) => a.date.localeCompare(b.date) || a.delta - b.delta);
  }

  // The same walk, day by day and after today's top-up, for the chart.
  const installmentsPath: PathPoint[] = [];
  {
    let bal = balanceOf(instId) + installmentsTopUp;
    const days = Math.min(120, Math.max(1, dayDiff(today, salary)));
    for (let d = 0; d < days; d++) {
      const date = addDay(today, d);
      const todays = events.filter((e) => e.date === date);
      for (const e of todays) bal += e.delta;
      installmentsPath.push({ date, balance: bal, events: todays.map((e) => ({ title: e.title, delta: e.delta })) });
    }
  }
  const installmentsLowest = installmentsPath.reduce(
    (m, p) => (p.balance < m.balance ? { date: p.date, balance: p.balance } : m),
    { date: installmentsPath[0]!.date, balance: installmentsPath[0]!.balance }
  );

  // Pace inside the current period: what the plan expects to be left today.
  const daysLeft = dayDiff(today, period.end) + 1;
  const expectedLeft = (periodBudget * daysLeft) / periodDays;
  const dailyLeftAfter = dailyLeft + transferToDaily + dailyTopUp + incomeIn(today, today);
  const dailyPace: DailyPace = {
    budget: periodBudget,
    left: dailyLeftAfter,
    daysLeft,
    perDay: daysLeft > 0 ? Math.max(0, dailyLeftAfter) / daysLeft : 0,
    expectedLeft,
    over: cashOutDue ? 0 : Math.max(0, expectedLeft - dailyLeftAfter - incomeIn(addDay(today, 1), period.end)),
  };

  /* ---- 4b. daily account, later periods (estimates) ---- */
  // Later periods run to the day before the salary; a short last one gets its days' share of the budget.
  let dailyReserveLater = 0;
  const dailyPeriods: DailyPeriod[] = [
    { start: period.start, end: period.end, need: dailyTopUp, usdt: toTether(dailyTopUp, usdtPrice, settings.bufferPercent) },
  ];
  for (let k = curIdx + 1; ; k++) {
    const { start, end } = periodBounds(k);
    if (start > horizonEnd) break;
    const days = dayDiff(start, end) + 1;
    const need = Math.max(0, (budget * days) / 14 - incomeIn(start, end));
    dailyReserveLater += need;
    dailyPeriods.push({ start, end, need, usdt: toTether(need, usdtPrice, settings.bufferPercent) });
  }

  /* ---- 5. USDT ---- */
  const buffer = settings.bufferPercent;
  const usdtForInstallments = toTether(installmentsTopUp, usdtPrice, buffer);
  const usdtForDaily = toTether(dailyTopUp, usdtPrice, buffer);
  const usdtToSell = usdtForInstallments + usdtForDaily;
  const usdtReserveLater = toTether(dailyReserveLater, usdtPrice, buffer);

  const usdtBalanceToday = usdtAssetId ? input.usdtHoldings : 0;
  const usdtIncomeInHorizon = input.incomes
    .filter((i) => i.currency === 'usdt' && i.amount > 0 && i.date <= horizonEnd)
    .reduce((s, i) => s + i.amount, 0);
  const usdtFree = usdtBalanceToday + usdtIncomeInHorizon - usdtDueInHorizon - usdtToSell - usdtReserveLater;
  if (usdtFree < -EPS) warnings.push({ kind: 'usdt-negative', amount: usdtFree });

  return {
    today, cycleStart, period, cashOutDue, nextCashOutDate, dailyPace, nextSalaryDate: salary, daysToSalary: dayDiff(today, salary), horizonEnd,
    installmentsTopUp, installmentsSpare, transferToDaily, dailyTopUp, dailyReserveLater,
    dailyPeriods,
    installmentsNeeded: balanceOf(instId) + installmentsTopUp - installmentsSpare,
    dailyNeeded: balanceOf(dailyId) + transferToDaily + dailyTopUp,
    installmentsBalance: balanceOf(instId), dailyBalance: balanceOf(dailyId), installmentsPath, installmentsLowest,
    usdtForInstallments, usdtForDaily, usdtToSell, usdtReserveLater,
    usdtBalanceToday, usdtDueInHorizon, usdtDebtAfter, usdtFree,
    timeline, funded, warnings,
  };
}

/* ----------------------------- default incomes ---------------------------- */

export type IncomeSourceTx = Pick<Transaction, 'id' | 'type' | 'date_string' | 'category_id' | 'target_amount' | 'target_asset_id' | 'target_wallet_id'>;

/**
 * Expected incomes from the last 3 months of cashflow. The main salary
 * (category «اصلی») is in USDT and arrives on `nextSalary`; the project
 * income (category «پروژه») is in Toman and arrives on the first of the next
 * Jalali month, into the daily account. The newest row of each category sets
 * the amount.
 */
export function defaultIncomes(input: {
  today: string;
  nextSalary: string;
  transactions: IncomeSourceTx[];
  categories: { id: string; name: string; kind: string }[];
  usdtAssetId: string | null;
}): ExpectedIncome[] {
  const since = fmt(addIntervalDate(parse(input.today), -3, 'month'));
  const idsOf = (name: string) =>
    new Set(input.categories.filter((c) => c.kind === 'income' && c.name.trim() === name).map((c) => c.id));
  const latest = (ids: Set<string>) =>
    input.transactions
      .filter((t) => t.type === 'INCOME' && t.category_id && ids.has(t.category_id) && t.date_string >= since && t.date_string <= input.today)
      .sort((a, b) => b.date_string.localeCompare(a.date_string))[0];

  const out: ExpectedIncome[] = [];
  const main = latest(idsOf('اصلی'));
  if (main && Number(main.target_amount) > 0) {
    const isUsdt = !!input.usdtAssetId && main.target_asset_id === input.usdtAssetId;
    out.push({
      id: 'main', label: 'حقوق اصلی', currency: isUsdt ? 'usdt' : 'irt', amount: Number(main.target_amount),
      date: input.nextSalary, destination: isUsdt ? 'usdt' : 'installments',
    });
  }
  const project = latest(idsOf('پروژه'));
  if (project && Number(project.target_amount) > 0) {
    out.push({
      id: 'project', label: 'حقوق پروژه', currency: 'irt', amount: Number(project.target_amount),
      date: firstOfNextJalaaliMonth(input.today), destination: 'daily',
    });
  }
  return out;
}

/** Expense categories that make up day-to-day spending. A category counts with everything under it. */
export const BUDGET_CATEGORY_NAMES = ['خوراک', 'خانه', 'ماشین', 'رفت‌وآمد', 'سلامت و زیبایی', 'خرید شخصی', 'تفریح', 'مالی'] as const;

/** Ids of the budget categories and of all their sub-categories. */
export function budgetCategoryIds(
  categories: { id: string; name: string; kind: string; parent_id: string | null }[]
): Set<string> {
  const expense = categories.filter((c) => c.kind === 'expense');
  const roots = (BUDGET_CATEGORY_NAMES as readonly string[]).map((n) => n.replace(/\u200c/g, ''));
  const out = new Set(
    expense.filter((c) => c.parent_id === null && roots.includes(c.name.trim().replace(/\u200c/g, ''))).map((c) => c.id)
  );
  // Children of a budget category (one level at a time, so any depth works).
  for (let changed = true; changed; ) {
    changed = false;
    for (const c of expense) {
      if (c.parent_id && out.has(c.parent_id) && !out.has(c.id)) {
        out.add(c.id);
        changed = true;
      }
    }
  }
  return out;
}

/**
 * Suggested `dailyBudget14d`: the average 14-day spending of the last 3 months
 * paid from the daily account. Only expenses in the budget categories
 * (`budgetCategoryIds`) count, and payments of installments, cheques and
 * subscriptions (`deadlineTxIds`, counted as deadlines already) are left out. The average runs over the whole
 * window, not over the days that had spending; with less than 3 months of
 * history it runs from the first expense. Null when there is too little data
 * (under 5 rows or under 4 weeks), and the page then asks the user.
 */
export function suggestDailyBudget(input: {
  today: string;
  dailyWalletId: string;
  transactions: Pick<Transaction, 'id' | 'type' | 'date_string' | 'source_wallet_id' | 'source_amount' | 'category_id'>[];
  deadlineTxIds: ReadonlySet<string>;
  /** Only expenses in these categories count (see `budgetCategoryIds`). */
  categoryIds: ReadonlySet<string>;
}): number | null {
  const since = fmt(addIntervalDate(parse(input.today), -3, 'month'));
  const inWindow = input.transactions.filter(
    (t) => t.type === 'EXPENSE' && t.source_wallet_id === input.dailyWalletId && t.date_string >= since && t.date_string <= input.today
  );
  const rows = inWindow.filter(
    (t) => !input.deadlineTxIds.has(t.id) && !!t.category_id && input.categoryIds.has(t.category_id)
  );
  if (rows.length < 5) return null;
  const first = inWindow.reduce((m, t) => (t.date_string < m ? t.date_string : m), inWindow[0]!.date_string);
  const days = dayDiff(first, input.today) + 1;
  if (days < 28) return null;
  const total = rows.reduce((s, t) => s + (Number(t.source_amount) || 0), 0);
  return Math.round((total / days) * 14);
}
