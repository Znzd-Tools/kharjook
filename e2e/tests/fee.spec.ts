import type { Page } from '@playwright/test';
import { dbRows, expect, open, test } from './fixtures';

type Tx = Record<string, unknown> & { id: string; type: string };

const newRows = async (before: Tx[]) => {
  const ids = new Set(before.map((t) => t.id));
  return (await dbRows<Tx>('transactions')).filter((t) => !ids.has(t.id));
};
const feeChips = (page: Page) => page.getByRole('group', { name: 'کارمزد' });

async function fillTransfer(page: Page, amount: string) {
  await page.getByRole('group', { name: 'از' }).getByRole('button', { name: 'ملت', exact: true }).click();
  await page.getByRole('group', { name: 'به' }).getByRole('button', { name: 'نقد', exact: true }).click();
  await page.getByLabel('مبلغ انتقال', { exact: true }).fill(amount);
}

test('transfer with a fee: saves both rows, makes the category, one undo removes both', async ({ page }) => {
  const before = await dbRows<Tx>('transactions');
  // In-app navigation, so the toast stays after saving.
  await open(page, '/');
  await page.getByRole('button', { name: /ثبت هزینه/ }).click();
  await page.getByRole('group', { name: 'نوع تراکنش' }).getByRole('button', { name: 'انتقال' }).click();
  await fillTransfer(page, '1000000');
  await feeChips(page).getByRole('button', { name: '۶٬۰۰۰' }).click();
  await page.getByRole('button', { name: 'ثبت انتقال' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(2);
  const rows = await newRows(before);
  const main = rows.find((r) => r.type === 'TRANSFER')!;
  const fee = rows.find((r) => r.type === 'EXPENSE')!;
  const cat = (await dbRows<{ id: string; name: string; kind: string }>('categories')).find((c) => c.name === 'کارمزد');
  expect(cat?.kind).toBe('expense');
  expect(main).toMatchObject({ source_wallet_id: 'w-irt', source_amount: 1000000, target_amount: 1000000, operation_id: null });
  expect(fee).toMatchObject({ source_wallet_id: 'w-irt', source_amount: 6000, amount_toman_at_time: 6000, category_id: cat?.id, date_string: main.date_string, operation_id: main.id });
  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(0);
});

test('expense with another fee amount; deleting the expense deletes its fee, undo returns both', async ({ page }) => {
  const before = await dbRows<Tx>('transactions');
  await open(page, '/transactions/new?type=EXPENSE');
  await page.getByLabel('مبلغ هزینه', { exact: true }).fill('300000');
  await page.getByRole('radio', { name: 'خوراک' }).click();
  await page.getByRole('group', { name: 'از' }).getByRole('button', { name: 'ملت', exact: true }).click();
  await feeChips(page).getByRole('button', { name: 'مبلغ دیگر' }).click();
  // Chosen but empty: say so, save nothing.
  await page.getByRole('button', { name: 'ثبت هزینه' }).click();
  await expect(page.getByText('مبلغ کارمزد را وارد کن.').first()).toBeVisible();
  expect(await newRows(before)).toHaveLength(0);
  await page.getByRole('textbox', { name: 'مبلغ کارمزد' }).fill('1450');
  await page.getByRole('button', { name: 'ثبت هزینه' }).click();
  await expect.poll(async () => (await newRows(before)).map((r) => r.source_amount).sort()).toEqual([1450, 300000]);

  const main = (await newRows(before)).find((r) => r.source_amount === 300000)!;
  await open(page, `/transactions/${main.id}/edit`);
  await expect(feeChips(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'حذف تراکنش' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(0);
  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(2);
});

test('no fee: one row; the choice is cleared after «ثبت و بعدی»', async ({ page }) => {
  const before = await dbRows<Tx>('transactions');
  await open(page, '/transactions/new?type=EXPENSE');
  await page.getByLabel('مبلغ هزینه', { exact: true }).fill('100000');
  await page.getByRole('radio', { name: 'خوراک' }).click();
  await page.getByRole('group', { name: 'از' }).getByRole('button', { name: 'ملت', exact: true }).click();
  await feeChips(page).getByRole('button', { name: '۲٬۱۵۰' }).click();
  await page.getByRole('button', { name: 'ثبت و بعدی' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(2);
  await expect(feeChips(page).getByRole('button', { name: 'ندارد' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('مبلغ هزینه', { exact: true }).fill('200000');
  await page.getByRole('button', { name: 'ثبت و بعدی' }).click();
  await expect.poll(async () => (await newRows(before)).length).toBe(3);
});

test('fee is offered only for a Toman wallet', async ({ page }) => {
  await open(page, '/transactions/new?type=EXPENSE&walletId=w-irt');
  await expect(feeChips(page)).toBeVisible();
  await open(page, '/transactions/new?type=EXPENSE&walletId=w-usd');
  await expect(page.getByLabel('مبلغ هزینه', { exact: true })).toBeVisible();
  await expect(feeChips(page)).toHaveCount(0);
});

test('amount plus fee over the balance is refused', async ({ page }) => {
  const before = await dbRows<Tx>('transactions');
  await open(page, '/transactions/new?type=TRANSFER');
  await fillTransfer(page, '1');
  await page.getByRole('button', { name: 'همه', exact: true }).click();
  await feeChips(page).getByRole('button', { name: '۶٬۰۰۰' }).click();
  await page.getByRole('button', { name: 'ثبت انتقال' }).click();
  await expect(page.getByText('موجودی برای مبلغ و کارمزد با هم کافی نیست.').first()).toBeVisible();
  expect(await newRows(before)).toHaveLength(0);
});
