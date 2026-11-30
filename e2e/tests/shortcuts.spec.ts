import { dbRows, expect, open, test } from './fixtures';

test('Home shortcuts: default tiles, unplaced badge, one tap to places; edit and save', async ({ page }) => {
  await open(page, '/');
  const nav = page.getByRole('navigation', { name: 'میانبرها' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  // Seed: 100 دلار has no place → badge on «محل دارایی‌ها».
  await nav.getByRole('link', { name: /^محل دارایی‌ها \(/ }).click();
  await expect(page).toHaveURL(/\/manage\/places/);

  await open(page, '/');
  await page.getByRole('region', { name: 'میانبرها' }).or(page.locator('section', { hasText: 'میانبرها' })).first().getByRole('button', { name: 'ویرایش' }).click();
  const sheet = page.getByRole('dialog', { name: 'انتخاب میانبرها' });
  await sheet.getByRole('checkbox', { name: /قیمت‌ها/ }).click(); // remove one
  await sheet.getByRole('checkbox', { name: /بودجه/ }).click(); // add one
  await sheet.getByRole('button', { name: 'ذخیره' }).click();
  await expect(nav.getByRole('link', { name: 'بودجه' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'قیمت‌ها' })).toHaveCount(0);
  await expect
    .poll(async () => ((await dbRows<{ dashboard_layout: { shortcuts: string[] } }>('user_preferences'))[0]?.dashboard_layout.shortcuts ?? []).includes('budget'))
    .toBe(true);
});
