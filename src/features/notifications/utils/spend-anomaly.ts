/**
 * Spending anomaly: a main expense category whose last 7 days are far above
 * its usual week. No limits to set: "usual" is the average of the 8 weeks
 * before. Pure, so it is unit-tested; the 10:00 job does the I/O.
 */
export interface AnomalyTx {
  /** Days before the reference day (1 = yesterday). */
  daysAgo: number;
  categoryId: string | null;
  toman: number;
}

export interface AnomalyCategory {
  id: string;
  name: string;
  parentId: string | null;
}

export interface SpendAnomaly {
  categoryId: string;
  name: string;
  weekToman: number;
  usualToman: number;
  ratio: number;
  /** Biggest sub-category in the last 7 days (null when the main one only). */
  topChild: { name: string; toman: number } | null;
}

export const ANOMALY_RULES = {
  /** Last 7 days at least this many times the usual week. */
  ratio: 2,
  /** And at least this much more than usual (ignore small noise). */
  minExtraToman: 1_000_000,
  /** Weeks of history used for "usual". */
  baselineWeeks: 8,
  /** Needs spending in this many of those weeks (a real habit, not a one-off). */
  minActiveWeeks: 3,
  /** At most this many alerts a day (biggest ratio first). */
  maxPerDay: 2,
} as const;

/** Main (root) category of a category id. */
function rootOf(id: string, byId: Map<string, AnomalyCategory>): string {
  let cur = byId.get(id);
  const seen = new Set<string>();
  while (cur?.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const next = byId.get(cur.parentId);
    if (!next) break;
    cur = next;
  }
  return cur?.id ?? id;
}

export function findSpendAnomalies(txs: AnomalyTx[], categories: AnomalyCategory[], rules = ANOMALY_RULES): SpendAnomaly[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const weeks = rules.baselineWeeks;
  // per root: [week0 (last 7 days), week1, … weekN]
  const buckets = new Map<string, number[]>();
  const children = new Map<string, Map<string, number>>();
  for (const t of txs) {
    if (!t.categoryId || !(t.toman > 0) || t.daysAgo < 1) continue;
    const w = Math.floor((t.daysAgo - 1) / 7);
    if (w > weeks) continue;
    const root = rootOf(t.categoryId, byId);
    const arr = buckets.get(root) ?? Array(weeks + 1).fill(0);
    arr[w] += t.toman;
    buckets.set(root, arr);
    if (w === 0 && t.categoryId !== root) {
      const m = children.get(root) ?? new Map<string, number>();
      m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.toman);
      children.set(root, m);
    }
  }
  const out: SpendAnomaly[] = [];
  for (const [root, arr] of buckets) {
    const week = arr[0]!;
    const base = arr.slice(1);
    const active = base.filter((v) => v > 0).length;
    if (active < rules.minActiveWeeks) continue;
    const usual = base.reduce((a, v) => a + v, 0) / weeks;
    if (usual <= 0 || week < usual * rules.ratio || week - usual < rules.minExtraToman) continue;
    const kids = [...(children.get(root) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]);
    const top = kids[0];
    out.push({
      categoryId: root,
      name: byId.get(root)?.name ?? 'بدون نام',
      weekToman: week,
      usualToman: usual,
      ratio: week / usual,
      topChild: top ? { name: byId.get(top[0])?.name ?? '', toman: top[1] } : null,
    });
  }
  return out.sort((a, b) => b.ratio - a.ratio).slice(0, rules.maxPerDay);
}

const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d });

/** Telegram text and push title/body for one anomaly. */
export function anomalyMessage(a: SpendAnomaly, money: (toman: number) => string) {
  const times = `${fa(a.ratio, 1)} برابر`;
  const top = a.topChild ? `\nبیشترش: ${a.topChild.name} (${money(a.topChild.toman)})` : '';
  return {
    telegram: `⚠️ خرج «${a.name}» این هفته ${times} همیشه است\n۷ روز گذشته: ${money(a.weekToman)}\nمعمول هر هفته: ${money(a.usualToman)}${top}`,
    title: `خرج «${a.name}» ${times} معمول`,
    body: `۷ روز گذشته ${money(a.weekToman)} · معمول ${money(a.usualToman)}`,
  };
}
