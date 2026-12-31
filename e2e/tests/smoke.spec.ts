import { expect, test } from './fixtures';

/** Every screen of the app must open without a crash or console error. */
const ROUTES = [
  '/', '/assets', '/assets/gold', '/wallets', '/wallets/w-irt', '/transactions', '/transactions/new',
  '/deadlines', '/deadlines/loans', '/deadlines/checks', '/deadlines/subscriptions', '/deadlines/persons',
  '/deadlines/persons/p-ali', '/prices', '/prices?edit=1', '/reports/cashflow', '/pnl', '/debts', '/portfolio-plan',
  '/settings', '/manage/assets', '/manage/wallets', '/manage/categories', '/manage/goals', '/manage/archive',
  '/manage/rates', '/manage/price-sources',
];

for (const route of ROUTES) {
  test(`opens ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/مشکلی پیش آمد|Application error|Unhandled Runtime Error|This page could not be found/)).toHaveCount(0);
  });
}

/** Removed screens: an old bookmark or notification still opens something useful. */
for (const [from, to] of [['/budget', '/manage/categories'], ['/liquidity', '/deadlines'], ['/calendar', '/deadlines'], ['/reports', '/reports/cashflow'], ['/reports/assets', '/pnl'], ['/manage/sell-targets', '/assets']] as const) {
  test(`${from} goes to ${to}`, async ({ page }) => {
    await page.goto(from);
    await expect(page).toHaveURL((u) => u.pathname === to);
  });
}
