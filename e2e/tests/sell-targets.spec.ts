import { dbRows, expect, open, test } from './fixtures';

type T = { asset_id: string; kind: string; value: number; armed: boolean };

test('dollar sell target: add on the asset page, reached → badge and Home attention', async ({ page }) => {
  await open(page, '/assets/gold');
  await page.getByRole('button', { name: 'هدف جدید' }).click();
  const sheet = page.getByRole('dialog', { name: /هدف برای طلا/ });
  await sheet.getByRole('radio', { name: 'قیمت دلاری' }).or(sheet.getByRole('button', { name: 'قیمت دلاری' })).first().click();
  // Seed gold = 90 USD → a target of 80 is already reached.
  await sheet.getByLabel('مقدار هدف').fill('80');
  await sheet.getByRole('button', { name: 'ثبت هدف' }).click();
  await expect.poll(async () => (await dbRows<T>('asset_sell_targets'))[0]).toMatchObject({ asset_id: 'gold', kind: 'price_above', value: 80, armed: true });
  await expect(page.getByText('به هدف رسید')).toBeVisible();

  await open(page, '/');
  await expect(page.getByText(/طلا به هدف فروش رسید/)).toBeVisible();

  // All targets page, reached from the labeled action on the assets tab.
  await open(page, '/assets');
  await page.getByRole('navigation', { name: 'کارهای دارایی‌ها' }).getByRole('button', { name: 'هدف‌های فروش' }).click();
  await expect(page).toHaveURL(/\/manage\/sell-targets/);
  await expect(page.getByText('طلا').first()).toBeVisible();
  await expect(page.getByText('به هدف رسید')).toBeVisible();
});
