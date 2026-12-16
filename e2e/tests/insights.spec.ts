import { test as failureTest } from '@playwright/test';
import { resetDb, stubNetwork, dbRows, expect, open, setRows, test } from './fixtures';

test('spendable summary opens liquidity directly without a row of report actions', async ({ page }) => {
  await open(page, '/');
  const brief = page.getByRole('region', { name: 'خلاصه امروز' });
  const spendable = brief.getByRole('link', { name: /جزئیات نقدینگی/ });
  await expect(spendable).toContainText('تا حقوق بعدی');
  await expect(spendable).toContainText('روزی');
  await expect(brief.locator('a[href^="/reports/"]')).toHaveCount(0);
  await expect(brief.locator('a[href="/liquidity"]')).toHaveCount(1);
  if (process.env.KJ_PREVIEW) await page.screenshot({ path: '/tmp/kj-brief.png', scale: 'css' });
  await spendable.click();
  await expect(page).toHaveURL(/\/liquidity/);
  await expect(page.getByRole('region', { name: 'پول قابل خرج' })).toBeVisible();
  await open(page, '/reports');
  await expect(page.locator('a[href="/reports/growth"], a[href="/reports/weekly"]')).toHaveCount(0);
});

test('calendar can skip and restore a planned payment without touching the ledger', async ({ page }) => {
  const before = await dbRows('transactions');
  await open(page, '/calendar?view=month');
  if (process.env.KJ_PREVIEW) await page.screenshot({ path: '/tmp/kj-month.png', scale: 'css' });
  await page.getByRole('button', { name: 'افزودن', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('عنوان', { exact: true }).fill('کلاس موسیقی');
  await sheet.getByLabel('مبلغ به تومان', { exact: true }).fill('200000');
  await sheet.getByRole('button', { name: 'ذخیره برنامه' }).click();
  await page.getByRole('button', { name: 'رد این نوبت' }).click();
  await page.getByRole('button', { name: 'برگرداندن کلاس موسیقی' }).click();
  await expect(page.getByRole('button', { name: 'رد این نوبت' })).toBeVisible();
  expect(await dbRows('transactions')).toEqual(before);
});

test('missing USD never selects a fictitious rate and the theme survives a reload', async ({ page }) => {
  await setRows('currency_rates', []);
  await open(page, '/');
  await expect(page.getByRole('link', { name: 'برای نمایش دلاری، نرخ دلار را وارد کن' })).toBeVisible();
  await page.getByRole('button', { name: 'تغییر واحد' }).click();
  await expect(page).toHaveURL(/manage\/rates/);
  await open(page, '/settings');
  await page.getByRole('radio', { name: 'روشن' }).click();
  await open(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  if (process.env.KJ_PREVIEW) await page.screenshot({ path: '/tmp/kj-brief-light.png', scale: 'css' });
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
  await expect(page.getByRole('region', { name: 'خلاصه امروز' })).toHaveCount(0);
  await page.unroute(route);
  await page.getByRole('button', { name: 'تلاش دوباره' }).click();
  await expect(page.getByRole('region', { name: 'خلاصه امروز' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a savings pot retains its deadline and monthly contribution without a ledger entry', async ({ page }) => {
  const before = await dbRows('transactions');
  await open(page, '/wallets/w-irt');
  await page.getByRole('button', { name: 'قلک جدید' }).click();
  const form = page.locator('#pot-form');
  await form.getByPlaceholder('مثلاً سفر، اضطراری').fill('آموزش موسیقی');
  await form.getByLabel('هدف (اختیاری)', { exact: true }).fill('15000000');
  await form.getByText('انتخاب تاریخ', { exact: true }).click();
  await page.getByRole('button', { name: 'تأیید', exact: true }).click();
  await page.getByRole('button', { name: 'افزودن قلک' }).click();
  await expect(page.getByText(/ماهی/).first()).toBeVisible();
  await open(page, '/wallets/w-irt');
  await expect(page.getByRole('button', { name: 'ویرایش آموزش موسیقی' })).toBeVisible();
  await expect(page.getByText(/ماهی/).first()).toBeVisible();
  expect(await dbRows('transactions')).toEqual(before);
});

test('privacy stays on when opening liquidity from home', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('button', { name: 'پنهان کردن مبالغ' }).click();
  await page.getByRole('region', { name: 'خلاصه امروز' }).getByRole('link', { name: /جزئیات نقدینگی/ }).click();
  await expect(page.getByRole('region', { name: 'پول قابل خرج' }).getByLabel('مبلغ پنهان').first()).toBeVisible();
});
