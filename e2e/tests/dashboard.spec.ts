import { dbRows, expect, open, setRows, test } from './fixtures';

const main = (page: import('@playwright/test').Page) => page.getByRole('main');

test('home answers: portfolio value, near payments, last transactions, goals', async ({ page }) => {
  await open(page, '/');
  await expect(page.getByRole('region', { name: 'ارزش سبد' })).toBeVisible();
  const payments = page.getByRole('region', { name: 'پرداخت نزدیک' });
  await expect(payments.getByRole('listitem')).toHaveCount(3);
  const last = page.getByRole('region', { name: 'آخرین تراکنش‌ها' });
  await expect(last.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('region', { name: 'هدف‌ها' }).getByRole('listitem')).toHaveCount(2);
  await payments.getByRole('link', { name: 'همه پرداخت‌ها' }).click();
  await expect(page).toHaveURL(/\/deadlines$/);
});

test('privacy mode hides amounts and is remembered', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('button', { name: 'پنهان کردن مبالغ' }).click();
  await expect(main(page).getByLabel('مبلغ پنهان').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'نمایش مبالغ' })).toBeVisible();
  await page.getByRole('button', { name: 'نمایش مبالغ' }).click();
});

test('pay an upcoming item from home, then undo', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('button', { name: 'پرداخت چک آقای رضایی' }).click();
  await expect.poll(async () => (await dbRows<{ status: string }>('checks'))[0]?.status).toBe('cleared');
  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(async () => (await dbRows<{ status: string }>('checks'))[0]?.status).toBe('pending');
});

test('a near payment says how much its wallet is short', async ({ page }) => {
  const checks = await dbRows('checks');
  await setRows('checks', checks.map((c) => (c.id === 'chk1' ? { ...c, amount: 9_000_000_000 } : c)));
  await open(page, '/');
  await expect(page.getByRole('region', { name: 'پرداخت نزدیک' }).getByText(/کم دارد/).first()).toBeVisible();
});
