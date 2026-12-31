import { test as failureTest } from '@playwright/test';
import { resetDb, stubNetwork, dbRows, expect, open, setRows, test } from './fixtures';

test('missing USD never selects a fictitious rate and the theme survives a reload', async ({ page }) => {
  await setRows('currency_rates', []);
  await open(page, '/');
  await expect(page.getByRole('link', { name: 'نرخ دلار را وارد کن' })).toBeVisible();
  await page.getByRole('link', { name: 'نرخ دلار را وارد کن' }).click();
  await expect(page).toHaveURL(/\/prices\?edit=1/);
  await open(page, '/settings');
  await page.getByRole('radio', { name: 'روشن' }).click();
  await open(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

failureTest('a missing transaction page blocks partial balances until a retry', async ({ page }) => {
  // This case intentionally produces a provider error. Check the failure and recovery explicitly.
  await resetDb();
  await stubNetwork(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [row] = await dbRows('transactions');
  await setRows(
    'transactions',
    Array.from({ length: 205 }, (_, i) => ({ ...row, id: 'tx' + i }))
  );
  const route = /rest\/v1\/transactions\?.*offset=200/;
  await page.route(route, (r) => r.fulfill({ json: [] }));
  await open(page, '/');
  await expect(page.getByText('دریافت اطلاعات کامل نشد.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'ارزش سبد' })).toHaveCount(0);
  await page.unroute(route);
  await page.getByRole('button', { name: 'تلاش دوباره' }).click();
  await expect(page.getByRole('region', { name: 'ارزش سبد' })).toBeVisible();
  expect(errors).toEqual([]);
});

