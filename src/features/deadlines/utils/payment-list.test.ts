import { describe, expect, it } from 'vitest';
import type { LoanInstallment } from '@/shared/types/domain';
import { buildTimeline, type TimelineItem } from './timeline';
import { groupByDay, listEnd, installmentsLeftLabel, providerOf, shortages, titleInGroup } from './payment-list';

const item = (key: string, over: Partial<TimelineItem> = {}): TimelineItem => ({
  key, id: key, kind: 'installment', title: key, due: '1405/10/30', amount: 10, currency: 'IRT', assetId: null,
  walletId: 'w', bucket: 'month', daysLeft: 3, partial: false, installmentsLeft: 2, ...over,
});

describe('providers', () => {
  it('knows every spelling and shortens the title', () => {
    for (const t of ['اسنپ پی - کفش', 'اسنپ‌پی کفش', 'کفش اسنپ‌ پی', 'کفش (اسنپ پی)', 'قسط اسنپ پی: کفش'])
      expect([t, providerOf(t)]).toEqual([t, 'اسنپ‌پی']);
    expect(titleInGroup('اسنپ پی - کفش')).toBe('کفش');
    expect(titleInGroup('قسط اسنپ‌پی: کفش')).toBe('کفش');
    expect(titleInGroup('دیجی پی (شمال)')).toBe('شمال');
    expect(titleInGroup('اسنپ پی')).toBe('اسنپ پی');
    expect(providerOf('وام مسکن')).toBeNull();
  });
});

describe('groupByDay', () => {
  it('joins installments of one provider on one day only', () => {
    const days = groupByDay([
      item('a', { title: 'اسنپ پی کفش', due: '1405/10/17' }),
      item('b', { title: 'اسنپ پی کفش' }),
      item('c', { title: 'وام' }),
      item('d', { title: 'اسنپ‌پی میز' }),
      item('e', { title: 'اسنپ پی', kind: 'check' }),
    ]);
    expect(days.map((d) => d.due)).toEqual(['1405/10/17', '1405/10/30']);
    expect(days[0]!.entries[0]!.type).toBe('single');
    expect(days[1]!.entries.map((e) => (e.type === 'group' ? e.items.map((i) => i.key) : e.item.key))).toEqual([['b', 'd'], 'c', 'e']);
  });
});

describe('shortages', () => {
  const run = (items: TimelineItem[], balance: number) =>
    Object.fromEntries(shortages(items, (i) => i.walletId, new Map([['w', balance]]), (i) => i.amount));
  it('uses up the wallet in date order; the second pays only its own gap', () => {
    expect(run([item('a', { amount: 24 }), item('b', { amount: 10 })], 5)).toEqual({ a: 19, b: 10 });
    expect(run([item('a', { amount: 4 }), item('b', { amount: 10 })], 5)).toEqual({ b: 9 });
  });
  it('is silent for far payments, asset loans and unknown wallets', () => {
    expect(run([item('a', { daysLeft: 8 }), item('b', { assetId: 'gold' }), item('c', { walletId: 'x' })], 0)).toEqual({});
  });
  it('a negative wallet does not add its debt to the gap', () => {
    expect(run([item('a')], -50)).toEqual({ a: 10 });
  });
});

describe('installments left', () => {
  const inst = (id: string, loan: string, due: string, paid = false) =>
    ({ id, loan_id: loan, due_date_string: due, amount: 5, paid_amount: paid ? 5 : 0, is_paid: paid }) as LoanInstallment;
  it('counts unpaid ones from this one on; 1 is the last', () => {
    const items = buildTimeline(
      { checks: [], subscriptions: [], installments: [inst('1', 'l', '1405/09/30', true), inst('2', 'l', '1405/10/30'), inst('3', 'l', '1405/11/30'), inst('4', 'm', '1405/10/30')] },
      { jy: 1405, jm: 10, jd: 10 }
    );
    expect(Object.fromEntries(items.map((i) => [i.id, i.installmentsLeft]))).toEqual({ '2': 2, '3': 1, '4': 1 });
    expect(installmentsLeftLabel(1)).toBe('قسط آخر');
    expect(installmentsLeftLabel(3)).toBe('۳ قسط مانده');
    expect(installmentsLeftLabel(null)).toBeNull();
  });
});

it('listEnd moves to the next month in the last week', () => {
  expect(listEnd({ jy: 1405, jm: 10, jd: 10 })).toBe('1405/10/31');
  expect(listEnd({ jy: 1405, jm: 12, jd: 27 })).toBe('1406/01/31');
});
