/**
 * v2 navigation map. Four tabs; every old destination has exactly one
 * home (see doc/ux/README.md §10).
 */
export type TabKey = 'home' | 'ledger' | 'portfolio' | 'plan';

export interface SubNavItem {
  href: string;
  label: string;
  /** Extra path prefixes that mark this item active. */
  match?: string[];
}

export interface MenuLink {
  href: string;
  label: string;
  icon: 'grid' | 'target' | 'settings' | 'rate' | 'coins' | 'wallet' | 'chart' | 'archive' | 'place' | 'loan' | 'check' | 'subscription' | 'person';
}

export interface TabConfig {
  key: TabKey;
  label: string;
  href: string;
  /** Path prefixes that belong to this tab. */
  prefixes: string[];
  title?: string;
  subNav?: SubNavItem[];
  menu?: MenuLink[];
  /** Show the menu as a named button instead of ⋯. */
  menuLabel?: string;
}

export const TABS: TabConfig[] = [
  { key: 'home', label: 'خانه', href: '/', prefixes: ['/'] },
  {
    key: 'ledger',
    label: 'تراکنش‌ها',
    href: '/transactions',
    prefixes: ['/transactions', '/reports'],
    title: 'تراکنش‌ها',
    subNav: [
      { href: '/transactions', label: 'تراکنش‌ها' },
      { href: '/reports/cashflow', label: 'گزارش' },
    ],
    menu: [
      { href: '/manage/categories', label: 'دسته‌بندی‌ها و سقف‌ها', icon: 'grid' },
      { href: '/settings', label: 'تنظیمات', icon: 'settings' },
    ],
  },
  {
    key: 'portfolio',
    label: 'سبد',
    href: '/assets',
    prefixes: ['/assets', '/wallets', '/prices', '/pnl', '/portfolio-plan'],
    title: 'سبد',
    subNav: [
      { href: '/assets', label: 'دارایی‌ها' },
      { href: '/wallets', label: 'کیف پول‌ها' },
      { href: '/pnl', label: 'سود و زیان' },
    ],
    menu: [
      { href: '/prices', label: 'قیمت‌ها و نرخ ارز', icon: 'rate' },
      { href: '/manage/goals', label: 'هدف‌ها', icon: 'target' },
      { href: '/portfolio-plan', label: 'برنامهٔ سبد', icon: 'chart' },
      { href: '/manage/places', label: 'محل نگهداری', icon: 'place' },
      { href: '/manage/assets', label: 'ویرایش دارایی‌ها', icon: 'coins' },
      { href: '/manage/wallets', label: 'ویرایش کیف پول‌ها', icon: 'wallet' },
      { href: '/manage/archive', label: 'بایگانی', icon: 'archive' },
      { href: '/settings', label: 'تنظیمات', icon: 'settings' },
    ],
  },
  {
    key: 'plan',
    label: 'برنامه',
    href: '/deadlines',
    prefixes: ['/deadlines', '/debts'],
    title: 'برنامه',
    menuLabel: 'مدیریت',
    menu: [
      { href: '/deadlines/loans', label: 'وام‌ها و قسط‌ها', icon: 'loan' },
      { href: '/deadlines/checks', label: 'چک‌ها', icon: 'check' },
      { href: '/deadlines/subscriptions', label: 'اشتراک‌ها', icon: 'subscription' },
      { href: '/deadlines/persons', label: 'اشخاص', icon: 'person' },
      { href: '/debts', label: 'همهٔ بدهی‌ها', icon: 'chart' },
    ],
  },
];

export function tabForPath(pathname: string): TabConfig | null {
  if (pathname === '/') return TABS[0]!;
  for (const tab of TABS.slice(1)) {
    if (tab.prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return tab;
  }
  return null;
}

/** Pages that show the tab bar and the tab header (list/root screens). */
const ROOTS = new Set(['/', '/transactions', '/reports/cashflow', '/assets', '/wallets', '/pnl', '/deadlines']);

export function isTabRoot(pathname: string): boolean {
  return ROOTS.has(pathname);
}

export function isSubNavActive(item: SubNavItem, pathname: string): boolean {
  if (pathname === item.href) return true;
  return (item.match ?? []).some((m) => pathname === m || pathname.startsWith(`${m}/`));
}
