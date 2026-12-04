import { dbRows, expect, open, test } from './fixtures';

type Row = { id: string; tags?: string[] };
type Tx = { id: string; tags?: string[]; note: string | null };

test('cheque form: a tag is saved and goes onto the payment transaction', async ({ page }) => {
  await open(page, '/deadlines/checks/chk1/edit');
  const tags = page.getByRole('textbox', { name: /برچسب/ }).or(page.getByPlaceholder(/برچسب تازه/));
  await tags.first().fill('عروسی');
  await tags.first().press('Enter');
  await expect(page.getByRole('button', { name: /#عروسی/ })).toBeVisible();
  await page.getByRole('button', { name: /ذخیره/ }).last().click();
  await expect.poll(async () => (await dbRows<Row>('checks')).find((c) => c.id === 'chk1')?.tags).toEqual(['عروسی']);

  const before = new Set((await dbRows<Tx>('transactions')).map((t) => t.id));
  await open(page, '/deadlines/checks');
  await page.getByLabel('چک چک آقای رضایی').getByRole('button', { name: 'تسویه' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /تسویه|ثبت|پرداخت/ }).last().click();
  await expect
    .poll(async () => (await dbRows<Tx>('transactions')).filter((t) => !before.has(t.id)).map((t) => t.tags))
    .toEqual([['عروسی']]);
});

test('loan and subscription forms show the tag picker', async ({ page }) => {
  await open(page, '/deadlines/loans/loan1/edit');
  await expect(page.getByText('برچسب‌ها', { exact: true })).toBeVisible();
  await open(page, '/deadlines/subscriptions/sub1/edit');
  await expect(page.getByText('برچسب‌ها', { exact: true })).toBeVisible();
});
