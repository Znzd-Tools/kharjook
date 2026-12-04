/**
 * Fun facts for the monthly report (1st of each Jalali month, about the month
 * before). Pure, tested. Each fact appears only when the data makes it
 * meaningful; the report shows the first few.
 */
import { JALALI_WEEKDAYS_FULL, weekdayOf } from './weekday';

export interface FactTx {
  date_string: string;
  toman: number;
  usd: number;
  categoryId: string | null;
  note: string | null;
}

export interface FactInput {
  /** All days of the month, in order ("1405/08/01" …). */
  days: string[];
  expenses: FactTx[];
  prevExpenses: FactTx[];
  categoryName: (id: string) => string;
  /** Main (root) category of an id, for month-to-month comparisons. */
  rootOf: (id: string) => string;
  /** Toman price of one gram of gold, when the user tracks gold. */
  goldGramToman: number | null;
  /** Dollar price at the end of the month (toman). */
  usdRate: number | null;
}

const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d });

function toman(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${fa(n / 1e9, 1)} میلیارد تومان`;
  if (abs >= 1e6) return `${fa(n / 1e6, 1)} میلیون تومان`;
  if (abs >= 1e3) return `${fa(n / 1e3)} هزار تومان`;
  return `${fa(n)} تومان`;
}

const dayLabel = (d: string) => {
  const [, m, day] = d.split('/');
  return `${fa(Number(day))}/${fa(Number(m))}`;
};

export function monthFacts(i: FactInput): string[] {
  const facts: string[] = [];
  const byDay = new Map<string, number>();
  for (const t of i.expenses) byDay.set(t.date_string, (byDay.get(t.date_string) ?? 0) + t.toman);
  const total = i.expenses.reduce((a, t) => a + t.toman, 0);
  if (i.expenses.length === 0) return ['😶 این ماه هیچ هزینه‌ای ثبت نشد.'];

  // Biggest single expense.
  const big = i.expenses.reduce((m, t) => (t.toman > m.toman ? t : m));
  const bigWhat = big.note?.trim() || (big.categoryId ? i.categoryName(big.categoryId) : 'بدون دسته');
  facts.push(`💸 بزرگ‌ترین خرج: «${bigWhat}» ${toman(big.toman)} (${dayLabel(big.date_string)}) — ${fa((big.toman / total) * 100)}٪ کل ماه`);

  // Most expensive day.
  const [topDay, topDayToman] = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0]!;
  if (byDay.size > 1) facts.push(`📅 گران‌ترین روز: ${dayLabel(topDay)} با ${toman(topDayToman)}`);

  // Most frequent category (habit).
  const counts = new Map<string, { n: number; sum: number }>();
  for (const t of i.expenses) {
    if (!t.categoryId) continue;
    const c = counts.get(t.categoryId) ?? { n: 0, sum: 0 };
    c.n++;
    c.sum += t.toman;
    counts.set(t.categoryId, c);
  }
  const freq = [...counts.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  if (freq && freq[1].n >= 5) {
    facts.push(`🔁 پرتکرارترین: «${i.categoryName(freq[0])}» ${fa(freq[1].n)} بار، جمعاً ${toman(freq[1].sum)} (هر بار حدود ${toman(freq[1].sum / freq[1].n)})`);
  }

  // No-spend days and the longest no-spend streak.
  const free = i.days.filter((d) => !byDay.has(d));
  let streak = 0;
  let best = 0;
  for (const d of i.days) {
    streak = byDay.has(d) ? 0 : streak + 1;
    best = Math.max(best, streak);
  }
  if (free.length > 0) facts.push(`🧘 ${fa(free.length)} روز بدون خرج${best >= 2 ? `؛ طولانی‌ترینش ${fa(best)} روز پشت سر هم` : ''}`);
  else facts.push('🏃 حتی یک روز هم بدون خرج نبود.');

  // Priciest weekday on average.
  const wd = Array.from({ length: 7 }, () => ({ sum: 0, days: 0 }));
  for (const d of i.days) {
    const w = weekdayOf(d);
    if (w == null) continue;
    wd[w]!.days++;
    wd[w]!.sum += byDay.get(d) ?? 0;
  }
  const avg = wd.map((x, k) => ({ k, v: x.days ? x.sum / x.days : 0 }));
  const top = avg.reduce((m, x) => (x.v > m.v ? x : m));
  const mean = total / Math.max(1, i.days.length);
  if (top.v > mean * 1.3) facts.push(`🗓 ${JALALI_WEEKDAYS_FULL[top.k]}‌ها گران‌ترین روز هفته‌ات بود: به‌طور میانگین ${toman(top.v)}`);

  // Biggest move vs last month, by main category.
  const roll = (txs: FactTx[]) => {
    const m = new Map<string, number>();
    for (const t of txs) if (t.categoryId) m.set(i.rootOf(t.categoryId), (m.get(i.rootOf(t.categoryId)) ?? 0) + t.usd);
    return m;
  };
  if (i.prevExpenses.length > 0) {
    const now = roll(i.expenses);
    const prev = roll(i.prevExpenses);
    let move: { id: string; diff: number; pct: number | null } | null = null;
    for (const id of new Set([...now.keys(), ...prev.keys()])) {
      const a = prev.get(id) ?? 0;
      const b = now.get(id) ?? 0;
      const diff = b - a;
      if (!move || Math.abs(diff) > Math.abs(move.diff)) move = { id, diff, pct: a > 0 ? (diff / a) * 100 : null };
    }
    if (move && Math.abs(move.diff) >= 20) {
      const dir = move.diff > 0 ? 'بیشتر' : 'کمتر';
      const p = move.pct != null ? ` (${fa(Math.abs(move.pct))}٪)` : '';
      facts.push(`📊 بزرگ‌ترین تغییر: «${i.categoryName(move.id)}» ${fa(Math.abs(move.diff))} دلار ${dir} از ماه قبل${p}`);
    }
  }

  // Playful conversions.
  if (i.goldGramToman && i.goldGramToman > 0) facts.push(`🥇 کل خرج این ماه = ${fa(total / i.goldGramToman, 1)} گرم طلا`);
  if (i.usdRate && i.usdRate > 0) facts.push(`☕ هر روز به‌طور میانگین ${fa(mean / i.usdRate, 1)} دلار خرج کردی`);

  return facts;
}
