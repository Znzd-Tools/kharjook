import { dbRows, expect, open, setRows, test } from './fixtures';

type Prefs = { dashboard_layout: { shortcuts: string[]; hidden?: string[] } };

test('home shortcuts: default tiles, unplaced badge, one tap to places', async ({ page }) => {
  await open(page, '/');
  const nav = page.getByRole('navigation', { name: 'میان‌برها' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  // Seed: 100 دلار has no place → badge on «محل دارایی‌ها».
  await nav.getByRole('link', { name: /^محل دارایی‌ها \(/ }).click();
  await expect(page).toHaveURL(/\/manage\/places/);
});

test('home shortcuts: my saved list comes back; edit keeps the other saved fields', async ({ page }) => {
  await setRows('user_preferences', [
    { user_id: 'u1', dashboard_layout: { hidden: ['movers'], shortcuts: ['prices', 'calendar', 'debts'] }, updated_at: '2026-11-01T00:00:00Z' },
  ]);
  await open(page, '/');
  const nav = page.getByRole('navigation', { name: 'میان‌برها' });
  // The calendar screen is gone, so its old shortcut is dropped.
  await expect(nav.getByRole('link')).toHaveText(['قیمت‌ها', 'بدهی‌ها']);
  await nav.getByRole('button', { name: 'افزودن' }).click();
  const sheet = page.getByRole('dialog', { name: 'انتخاب میان‌برها' });
  await sheet.getByRole('checkbox', { name: /وام‌ها/ }).click();
  await sheet.getByRole('button', { name: 'ذخیره' }).click();
  await expect(nav.getByRole('link')).toHaveText(['قیمت‌ها', 'بدهی‌ها', 'وام‌ها']);
  await expect
    .poll(async () => (await dbRows<Prefs>('user_preferences'))[0]?.dashboard_layout)
    .toEqual({ hidden: ['movers'], shortcuts: ['prices', 'debts', 'loans'] });
});
