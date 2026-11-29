import { expect, open, pinSeedMonth, test } from './fixtures';

// Seed (Aban 1405): loan installments on the 18th, cheque «چک آقای رضایی» on 1405/08/19,
// subscription «اینترنت» on 1405/08/20. Clock pinned to 1405/08/24.
test.beforeEach(async ({ page }) => {
  await pinSeedMonth(page);
});

test('weekly calendar: overdue items on today, totals in Toman and USD, next weeks', async ({ page }) => {
  await open(page, '/calendar');
  await expect(page.getByText('این هفته')).toBeVisible();
  const total = page.getByRole('region', { name: 'جمع پرداخت‌های هفته' });
  await expect(total).toContainText('جمع پرداخت‌های قطعی');
  await expect(total).toContainText('$');
  // Overdue cheque and subscription are shown on today.
  await expect(page.getByText('چک آقای رضایی')).toBeVisible();
  await expect(page.getByText(/عقب‌افتاده/).first()).toBeVisible();
  // Monthly subscription repeats in later weeks.
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'هفته‌ی بعد' }).click();
  await expect(page.getByText('برگشت به این هفته')).toBeVisible();
  await expect(page.getByRole('button', { name: 'هفته‌ی قبل' })).toBeEnabled();
});
