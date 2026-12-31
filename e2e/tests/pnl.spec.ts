import { expect, open, test } from './fixtures';

test('profit: Toman and USD together in every range; percent only for what I hold now', async ({ page }) => {
  await open(page, '/pnl');
  const card = page.getByRole('region', { name: 'سود و زیان', exact: true });
  await expect(card).toContainText('تومان');
  await expect(card).toContainText('دلار');
  await expect(card).toContainText('٪');
  for (const name of ['امسال', 'از ابتدا']) {
    await page.getByRole('radio', { name }).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await expect(card).not.toContainText('٪');
  }
});

test('an asset row opens the asset', async ({ page }) => {
  await open(page, '/pnl?view=allTime');
  await page.getByRole('region', { name: 'دارایی‌ها' }).getByRole('link', { name: /طلا/ }).first().click();
  await expect(page).toHaveURL(/\/assets\/gold/);
});

test('asset page: last trades, then all trades with the holding periods', async ({ page }) => {
  await open(page, '/assets/gold');
  await expect(page.getByRole('region', { name: 'سود و زیان', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'همه معامله‌ها' }).click();
  const section = page.getByRole('region', { name: 'دوره‌های نگهداری' });
  await expect(section.getByRole('listitem')).toHaveCount(2);
  await expect(section).toContainText('بسته شده');
});
