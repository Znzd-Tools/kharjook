/**
 * The one Telegram message about payments (10:00 Tehran). It is sent only on
 * a day that needs it: something is overdue, due today, or on one of its
 * "N days before" reminder days. It then also shows the next three days.
 * Pure, so it is unit-tested.
 */
import { formatMoney } from '@/design-system/lib/format';
import { daysLeftLabel, type TimelineItem } from '@/features/deadlines/utils/timeline';

export const AHEAD_DAYS = 3;

export interface PaymentsMessageInput {
  dateLabel: string;
  /** Sorted by due date (as `buildTimeline` returns them). */
  items: TimelineItem[];
  /** "N days before" of an item. */
  reminderDays: (item: TimelineItem) => number[];
  /** Amount as text, e.g. «۱۵٫۷ میلیون تومان». */
  amountText: (item: TimelineItem) => string;
  toToman: (item: TimelineItem) => number;
  walletFor: (item: TimelineItem) => string | null;
  walletName: (id: string | null) => string | null;
  shortage: ReadonlyMap<string, number>;
}

const money = (toman: number) => formatMoney(toman, { compact: true }).text;

export function buildPaymentsMessage(i: PaymentsMessageInput): string | null {
  const reminded = (x: TimelineItem) => i.reminderDays(x).includes(x.daysLeft);
  if (!i.items.some((x) => x.daysLeft <= 0 || reminded(x))) return null;

  const shown = i.items.filter((x) => x.daysLeft <= AHEAD_DAYS || reminded(x));
  const line = (x: TimelineItem) =>
    [
      `• ${x.title}`,
      i.amountText(x),
      x.daysLeft !== 0 ? daysLeftLabel(x.daysLeft) : null,
      x.installmentsLeft === 1 ? '🏁 قسط آخر' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const block = (title: string, list: TimelineItem[]) => {
    if (!list.length) return [];
    const total = list.reduce((s, x) => s + i.toToman(x), 0);
    return ['', list.length > 1 && total > 0 ? `${title} · ${money(total)}` : title, ...list.map(line)];
  };

  // One line per wallet: how much to move into it.
  const lack = new Map<string, number>();
  for (const x of shown) {
    const wallet = i.walletName(i.walletFor(x));
    const amount = i.shortage.get(x.key);
    if (wallet && amount) lack.set(wallet, (lack.get(wallet) ?? 0) + amount);
  }

  return [
    `📅 پرداخت‌ها · ${i.dateLabel}`,
    ...block('🔴 عقب‌افتاده', shown.filter((x) => x.daysLeft < 0)),
    ...block('🟠 امروز', shown.filter((x) => x.daysLeft === 0)),
    ...block('🗓 روزهای بعد', shown.filter((x) => x.daysLeft > 0)),
    ...(lack.size ? ['', ...[...lack].map(([wallet, amount]) => `⚠️ ${wallet} ${money(amount)} کم دارد`)] : []),
  ].join('\n');
}
