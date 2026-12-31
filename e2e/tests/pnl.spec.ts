import { expect, open, test } from './fixtures';

test('profit: Toman and USD together in every range', async ({ page }) => {
  await open(page, '/pnl');
  const card = page.getByRole('region', { name: 'سود و زیان', exact: true });
  await expect(card).toContainText('تومان');
  await expect(card).toContainText('دلار');
  await expect(card).toContainText('٪');
  for (const name of ['امسال', 'از ابتدا']) {
    await page.getByRole('radio', { name }).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await expect(card).toContainText('٪');
  }
});

test('an asset row opens the asset', async ({ page }) => {
  await open(page, '/pnl?view=allTime');
  await page.getByRole('region', { name: 'دارایی‌ها' }).getByRole('link', { name: /طلا/ }).first().click();
  await expect(page).toHaveURL(/\/assets\/gold/);
});

test('asset page: every range at once, the goal and the place', async ({ page }) => {
  await open(page, '/assets/gold');
  const table = page.getByRole('region', { name: 'سود و زیان', exact: true });
  for (const [name, note] of [['فعال', 'از '], ['امسال', 'از ۱ فروردین'], ['از ابتدا', 'از ']] as const) {
    const row = table.getByRole('row', { name: new RegExp(`^${name}`) });
    await expect(row).toContainText(note);
    await expect(row.getByRole('cell')).toHaveCount(2);
    await expect(row).toContainText('٪');
  }
  await expect(page.getByRole('region', { name: 'هدف', exact: true })).toContainText('از ۲۰ گرم');
  await expect(page.getByRole('region', { name: 'محل نگهداری' })).toBeVisible();
});

test('assets list: the profit range is named and can change', async ({ page }) => {
  await open(page, '/assets');
  const row = page.getByRole('button', { name: /طلا/ }).first();
  const active = await row.innerText();
  await page.getByRole('radio', { name: 'سود از ابتدا' }).click();
  await expect.poll(() => row.innerText()).not.toBe(active);
});

test('asset page: last trades, then all trades with the holding periods', async ({ page }) => {
  await open(page, '/assets/gold');
  await expect(page.getByRole('region', { name: 'سود و زیان', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'همه معامله‌ها' }).click();
  const section = page.getByRole('region', { name: 'دوره‌های نگهداری' });
  await expect(section.getByRole('listitem')).toHaveCount(2);
  await expect(section).toContainText('بسته شده');
});
