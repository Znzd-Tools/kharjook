/**
 * Home shortcuts: deep links to screens that are 2–4 taps away. Keys only
 * (no React) so the layout code can validate stored lists.
 */
export const SHORTCUTS = [
  { key: 'places', label: 'محل دارایی‌ها', href: '/manage/places' },
  { key: 'goals', label: 'اهداف', href: '/manage/goals' },
  { key: 'sell', label: 'هدف‌های فروش', href: '/manage/sell-targets' },
  { key: 'calendar', label: 'تقویم پرداخت', href: '/calendar' },
  { key: 'debts', label: 'بدهی‌ها', href: '/debts' },
  { key: 'persons', label: 'اشخاص', href: '/deadlines/persons' },
  { key: 'cashflow', label: 'گزارش خرج', href: '/reports/cashflow' },
  { key: 'plan', label: 'برنامه سبد', href: '/portfolio-plan' },
  { key: 'prices', label: 'قیمت‌ها', href: '/prices' },
  { key: 'deadlines', label: 'سررسیدها', href: '/deadlines' },
  { key: 'budget', label: 'بودجه', href: '/budget' },
  { key: 'pnl', label: 'سود و زیان', href: '/pnl' },
  { key: 'convert', label: 'تبدیل دارایی', href: '/transactions/new?type=CONVERT' },
  { key: 'archive', label: 'بایگانی', href: '/manage/archive' },
  { key: 'rates', label: 'نرخ ارزها', href: '/manage/rates' },
  { key: 'categories', label: 'دسته‌ها و سقف‌ها', href: '/manage/categories' },
  { key: 'notifications', label: 'اعلان‌ها', href: '/settings/notifications' },
] as const;

export type ShortcutKey = (typeof SHORTCUTS)[number]['key'];
export const MAX_SHORTCUTS = 8;
export const DEFAULT_SHORTCUTS: ShortcutKey[] = ['places', 'goals', 'calendar', 'debts', 'persons', 'cashflow', 'plan', 'prices'];

export const isShortcutKey = (k: unknown): k is ShortcutKey => SHORTCUTS.some((s) => s.key === k);

/** Clean a stored list: known keys, no repeats, at most 8; default when missing. */
export function normalizeShortcuts(raw: unknown): ShortcutKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SHORTCUTS];
  return [...new Set(raw.filter(isShortcutKey))].slice(0, MAX_SHORTCUTS);
}
