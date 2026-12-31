import { dbRows, expect, open, test } from './fixtures';

type Row = Record<string, unknown> & { id: string };

/** Today in Tehran as the app stores it (the server's own date). */
const todayTehran = () => {
  const parts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}/${get('month')}/${get('day')}`;
};

test('one-tap pay a check, then undo restores everything', async ({ page }) => {
  const before = await dbRows<Row>('transactions');
  await open(page, '/deadlines');
  await page.getByRole('button', { name: 'پرداخت چک آقای رضایی' }).click();
  await expect.poll(async () => (await dbRows<Row>('checks'))[0]?.status).toBe('cleared');
  const created = (await dbRows<Row>('transactions')).filter((t) => !before.some((b) => b.id === t.id));
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ type: 'EXPENSE', source_wallet_id: 'w-irt', source_amount: 12000000, date_string: todayTehran() });

  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(async () => (await dbRows<Row>('checks'))[0]?.status).toBe('pending');
  expect((await dbRows<Row>('checks'))[0]).toMatchObject({ cleared_at: null, paid_transaction_id: null });
  await expect.poll(async () => (await dbRows<Row>('transactions')).length).toBe(before.length);
});

test('one-tap pay an installment', async ({ page }) => {
  await open(page, '/deadlines');
  await page.getByRole('button', { name: 'پرداخت وام مسکن' }).first().click();
  await expect.poll(async () => (await dbRows<Row>('loan_installments')).find((i) => i.id === 'inst7')?.is_paid).toBe(true);
  // Paid today, and paying a loan back is not spending.
  const row = (await dbRows<Row>('transactions')).find((t) => t.note === 'وام مسکن');
  expect(row).toMatchObject({ date_string: todayTehran(), is_loan_flow: true });
});

test('pay a subscription advances its next due date; undo moves it back', async ({ page }) => {
  await open(page, '/deadlines');
  await page.getByRole('button', { name: 'پرداخت اینترنت' }).click();
  await expect.poll(async () => (await dbRows<Row>('subscriptions'))[0]?.next_due_date_string).toBe('1405/09/20');
  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(async () => (await dbRows<Row>('subscriptions'))[0]?.next_due_date_string).toBe('1405/08/20');
  expect(await dbRows('subscription_payments')).toHaveLength(0);
});

test('partial payment of an installment', async ({ page }) => {
  await open(page, '/deadlines');
  await page.getByRole('button', { name: 'گزینه‌های وام مسکن' }).first().click();
  await page.getByRole('button', { name: 'مبلغ یا تاریخ دیگر…' }).click();
  await page.getByRole('dialog').getByRole('textbox').first().fill('2000000');
  await page.getByRole('button', { name: 'ثبت پرداخت' }).click();
  await expect.poll(async () => (await dbRows<Row>('loan_installments')).find((i) => i.id === 'inst7')).toMatchObject({ paid_amount: 2000000, is_paid: false });
});

test('person settle opens a pre-filled transfer', async ({ page }) => {
  await open(page, '/deadlines');
  await page.getByRole('radio', { name: /طلب و بدهی/ }).click();
  await expect(page).toHaveURL(/v=people/);
  await page.getByRole('button', { name: 'تسویه' }).click();
  await expect(page).toHaveURL(/type=TRANSFER.*personId=p-ali/);
});

test('every hub stays reachable (one segment each)', async ({ page }) => {
  await open(page, '/deadlines');
  for (const name of ['چک‌ها', 'اشتراک‌ها']) await expect(page.getByRole('link', { name: new RegExp(name) }).last()).toBeVisible();
  await page.getByRole('radio', { name: /وام‌ها/ }).click();
  await expect(page.getByText('مدیریت و وام جدید')).toBeVisible();
  await page.getByRole('radio', { name: /طلب و بدهی/ }).click();
  await expect(page.getByText('همه اشخاص')).toBeVisible();
});

test('plan: filter by type only (no category filter)', async ({ page }) => {
  await open(page, '/deadlines');
  await expect(page.getByRole('group', { name: 'دسته' })).toHaveCount(0);
  await page.getByRole('button', { name: 'چک', exact: true }).click();
  await expect(page.getByRole('button', { name: 'پرداخت چک آقای رضایی' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'پرداخت وام مسکن' })).toHaveCount(0);
});

test('plan: a Lira subscription shows ₺, not Toman', async ({ page }) => {
  await open(page, '/deadlines');
  const row = page.getByRole('listitem').filter({ hasText: 'Spotify' });
  await expect(row).toContainText('₺');
  await expect(row).toContainText('۹۹٫۹۹');
});

test('installments of a deleted loan never show', async ({ page }) => {
  await open(page, '/deadlines');
  await expect(page.getByRole('button', { name: 'پرداخت وام مسکن' }).first()).toBeVisible();
  await expect(page.getByText('وام حذف‌شده')).toHaveCount(0);
  await open(page, '/debts');
  await expect(page.getByText('وام مسکن').first()).toBeVisible();
  await expect(page.getByText('وام حذف‌شده')).toHaveCount(0);
});
