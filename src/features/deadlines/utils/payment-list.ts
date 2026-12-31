/**
 * The برنامه list: payments by day, installments of one provider on one day
 * as one row, and how much a wallet lacks for a payment. Pure, tested.
 */
import { formatJalaali, addDays, type JalaaliDate } from '@/shared/utils/jalali';
import type { TimelineItem } from './timeline';

export type PaymentEntry =
  | { type: 'single'; key: string; item: TimelineItem }
  | { type: 'group'; key: string; title: string; items: TimelineItem[] };

export interface PaymentDay {
  due: string;
  daysLeft: number;
  items: TimelineItem[];
  entries: PaymentEntry[];
}

/** Letter gap: a space, a half space, both or none. */
const G = '[\\s\\u200c\\u200f]*';
const PROVIDERS: { name: string; re: RegExp }[] = [
  { name: 'اسنپ‌پی', re: new RegExp(`(?:اقساط|قسط)?${G}اسنپ${G}پ[یي]`) },
  { name: 'دیجی‌پی', re: new RegExp(`(?:اقساط|قسط)?${G}د[یي]ج[یي]${G}پ[یي]`) },
];

export function providerOf(title: string): string | null {
  return PROVIDERS.find((p) => p.re.test(title))?.name ?? null;
}

/** «اسنپ پی - کفش» → «کفش». The full title when nothing else is left. */
export function titleInGroup(title: string): string {
  const provider = PROVIDERS.find((p) => p.re.test(title));
  if (!provider) return title;
  const edge = /^[\s\u200c\u200f\-–—:،,./|·_]+|[\s\u200c\u200f\-–—:،,./|·_]+$/g;
  let rest = title.replace(provider.re, ' ').replace(/\s+/g, ' ').replace(edge, '');
  const wrapped = /^\(([^()]*)\)$/.exec(rest);
  if (wrapped) rest = wrapped[1]!.trim();
  return rest || title;
}

/** `items` must be sorted by due date (as `buildTimeline` returns them). */
export function groupByDay(items: TimelineItem[]): PaymentDay[] {
  const days = new Map<string, TimelineItem[]>();
  for (const i of items) days.set(i.due, [...(days.get(i.due) ?? []), i]);
  return [...days].map(([due, list]) => {
    const byProvider = new Map<string, TimelineItem[]>();
    const provider = (i: TimelineItem) => (i.kind === 'installment' && !i.assetId ? providerOf(i.title) : null);
    for (const i of list) {
      const p = provider(i);
      if (p) byProvider.set(p, [...(byProvider.get(p) ?? []), i]);
    }
    const entries: PaymentEntry[] = [];
    const done = new Set<string>();
    for (const item of list) {
      const p = provider(item);
      const mates = p ? byProvider.get(p)! : [];
      if (!p || mates.length < 2) entries.push({ type: 'single', key: item.key, item });
      else if (!done.has(p)) {
        done.add(p);
        entries.push({ type: 'group', key: `group:${due}:${p}`, title: p, items: mates });
      }
    }
    return { due, daysLeft: list[0]!.daysLeft, items: list, entries };
  });
}

/** Money usually arrives before a far payment, so warn only for near ones. */
export const SHORTAGE_DAYS = 7;

/**
 * Toman each near payment lacks, when a wallet pays its items in date order.
 * Items without a wallet, or whose value is unknown, are left out.
 */
export function shortages(
  items: TimelineItem[],
  walletOf: (item: TimelineItem) => string | null,
  balanceToman: ReadonlyMap<string, number>,
  toToman: (item: TimelineItem) => number
): Map<string, number> {
  const left = new Map(balanceToman);
  const out = new Map<string, number>();
  for (const item of items) {
    if (item.assetId || item.daysLeft > SHORTAGE_DAYS) continue;
    const wallet = walletOf(item);
    const need = toToman(item);
    if (!wallet || !left.has(wallet) || !(need > 0)) continue;
    const have = Math.max(0, left.get(wallet)!);
    left.set(wallet, have - need);
    if (need - have >= 1) out.set(item.key, need - have);
  }
  return out;
}

/** «قسط آخر» / «۳ قسط مانده»; null when it is not an installment. */
export function installmentsLeftLabel(left: number | null): string | null {
  if (left == null) return null;
  return left <= 1 ? 'قسط آخر' : `${left.toLocaleString('fa-IR')} قسط مانده`;
}

/** The first list goes to the end of this month; of the next one in the last week, so it is never almost empty. */
export function listEnd(today: JalaaliDate): string {
  return `${formatJalaali(addDays(today, 7)).slice(0, 7)}/31`;
}
