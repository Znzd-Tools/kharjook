import { dbRows, expect, open, setRows, test } from './fixtures';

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

test('payments of one day: one group, paid together, one undo', async ({ page }) => {
  const [inst] = (await dbRows<Row>('loan_installments')).filter((i) => i.id === 'inst7');
  const loans = await dbRows<Row>('loans');
  const loan = loans.find((l) => l.id === inst!.loan_id)!;
  await setRows('loans', [{ ...loan, title: 'اسنپ پی - کفش' }, { ...loan, id: 'loan-2', title: 'اسنپ پی - کتاب' }]);
  // Same provider, same day; the only installment left of the second loan.
  await setRows('loan_installments', [...(await dbRows<Row>('loan_installments')), { ...inst!, id: 'inst-2', loan_id: 'loan-2' }]);
  await setRows('checks', []);
  await open(page, '/deadlines');
  await expect(page.getByRole('button', { name: 'پرداخت همه اسنپ‌پی' }).first()).toBeVisible();
  // The badge says how many of the group are a last installment.
  await expect(page.getByRole('listitem').filter({ hasText: 'اسنپ‌پی' }).first()).toContainText('۱ قسط آخر');
  const before = (await dbRows('transactions')).length;
  const paid = async () => (await dbRows<Row>('loan_installments')).filter((i) => ['inst7', 'inst-2'].includes(i.id) && i.is_paid).length;
  await page.getByRole('button', { name: 'پرداخت همه اسنپ‌پی' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'پرداخت همه', exact: true }).click();
  await expect.poll(paid).toBe(2);
  await page.getByRole('button', { name: 'برگردان' }).click();
  await expect.poll(paid).toBe(0);
  await expect.poll(async () => (await dbRows('transactions')).length).toBe(before);
});

test('the last installment of a loan says so', async ({ page }) => {
  await setRows('loan_installments', (await dbRows<Row>('loan_installments')).filter((i) => i.id === 'inst7'));
  await open(page, '/deadlines');
  await expect(page.getByRole('listitem').filter({ hasText: 'وام مسکن' })).toContainText('قسط آخر');
});

test('loans, cheques, subscriptions and persons are one tap away in «مدیریت»', async ({ page }) => {
  for (const [name, url] of [['وام‌ها و قسط‌ها', /loans/], ['چک‌ها', /checks/], ['اشتراک‌ها', /subscriptions/], ['اشخاص', /persons/]] as const) {
    await open(page, '/deadlines');
    await page.getByRole('button', { name: 'مدیریت' }).click();
    await page.getByRole('menuitem', { name }).click();
    await expect(page).toHaveURL(url);
  }
});
