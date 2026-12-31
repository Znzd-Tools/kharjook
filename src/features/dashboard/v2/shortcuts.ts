/**
 * Home shortcuts: deep links to screens that are 2–4 taps away. Keys only
 * (no React) so stored lists can be validated and tested.
 */
export const SHORTCUTS = [
  { key: 'places', label: 'محل دارایی‌ها', href: '/manage/places' },
  { key: 'goals', label: 'هدف‌ها', href: '/manage/goals' },
  { key: 'pnl', label: 'سود و زیان', href: '/pnl' },
  { key: 'debts', label: 'بدهی‌ها', href: '/debts' },
  { key: 'persons', label: 'اشخاص', href: '/deadlines/persons' },
  { key: 'cashflow', label: 'گزارش خرج', href: '/reports/cashflow' },
  { key: 'plan', label: 'برنامهٔ سبد', href: '/portfolio-plan' },
  { key: 'prices', label: 'قیمت‌ها', href: '/prices' },
  { key: 'deadlines', label: 'پرداخت‌ها', href: '/deadlines' },
  { key: 'loans', label: 'وام‌ها', href: '/deadlines/loans' },
  { key: 'convert', label: 'تبدیل دارایی', href: '/transactions/new?type=CONVERT' },
  { key: 'categories', label: 'دسته‌ها و سقف‌ها', href: '/manage/categories' },
  { key: 'archive', label: 'بایگانی', href: '/manage/archive' },
  { key: 'notifications', label: 'اعلان‌ها', href: '/settings/notifications' },
] as const;

export type ShortcutKey = (typeof SHORTCUTS)[number]['key'];
export const MAX_SHORTCUTS = 8;
export const DEFAULT_SHORTCUTS: ShortcutKey[] = ['places', 'goals', 'pnl', 'debts', 'persons', 'cashflow', 'plan', 'prices'];

export const isShortcutKey = (k: unknown): k is ShortcutKey => SHORTCUTS.some((s) => s.key === k);

/** Clean a stored list: known keys, no repeats, at most 8; default when missing. */
export function normalizeShortcuts(raw: unknown): ShortcutKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SHORTCUTS];
  return [...new Set(raw.filter(isShortcutKey))].slice(0, MAX_SHORTCUTS);
}
