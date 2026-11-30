import { dbRows, expect, open, test } from './fixtures';

type Tx = { id: string; type: string; tags?: string[]; source_amount: number };

test('tag an expense; filter the ledger and the report by tag', async ({ page }) => {
  const before = await dbRows<Tx>('transactions');
  await open(page, '/transactions/new?type=EXPENSE');
  await page.getByLabel('مبلغ هزینه', { exact: true }).fill('420000');
  await page.getByRole('radio', { name: 'خوراک' }).click();
  await page.getByText('جزئیات').click();
  await page.getByLabel('برچسب تازه').fill('سفر شمال');
  await page.getByLabel('برچسب تازه').press('Enter');
  await expect(page.getByRole('button', { name: /#سفر شمال ×/ })).toBeVisible();
  await page.getByRole('button', { name: 'ثبت هزینه' }).click();
  await expect(page).not.toHaveURL(/\/transactions\/new/);
  await expect
    .poll(async () => (await dbRows<Tx>('transactions')).find((t) => !before.some((b) => b.id === t.id))?.tags)
    .toEqual(['سفر شمال']);

  await open(page, '/transactions');
  await page.getByRole('group', { name: 'برچسب' }).getByRole('button', { name: '#سفر شمال' }).click();
  // Rows only (the filter chip also says #سفر شمال): the row's title is its category.
  const rows = page.getByRole('main').getByRole('button', { name: /#سفر شمال/ }).filter({ hasText: 'خوراک' });
  await expect(rows).toHaveCount(1);

  await open(page, '/reports/cashflow?period=month&tag=' + encodeURIComponent('سفر شمال'));
  await expect(page.getByRole('region', { name: 'مانده دوره' })).toContainText('۴۲۰٬۰۰۰');
});
