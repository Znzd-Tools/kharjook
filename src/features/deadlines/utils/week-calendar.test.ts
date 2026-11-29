import { describe, expect, it } from 'vitest';
import type { Subscription } from '@/shared/types/domain';
import type { TimelineItem } from './timeline';
import { buildWeek, weekStartOf, withSubscriptionRepeats } from './week-calendar';

const item = (p: Partial<TimelineItem>): TimelineItem => ({
  key: `k${Math.random()}`, kind: 'installment', id: 'x', title: 't', due: '1405/09/10', amount: 100, currency: 'IRT',
  assetId: null, walletId: null, bucket: 'week', daysLeft: 0, partial: false, ...p,
});
const value = (i: TimelineItem) => ({ toman: i.amount, usd: i.amount / 100 });
// 1405/09/07 is a Saturday.
const today = { jy: 1405, jm: 9, jd: 7 };

describe('week calendar', () => {
  it('week starts on Saturday', () => {
    expect(weekStartOf({ jy: 1405, jm: 9, jd: 12 })).toEqual(today);
    expect(weekStartOf(today, 1)).toEqual({ jy: 1405, jm: 9, jd: 14 });
  });

  it('puts items on their day, totals in Toman and USD, by kind', () => {
    const items = withSubscriptionRepeats(
      [item({ due: '1405/09/10', amount: 300 }), item({ due: '1405/09/10', amount: 200, kind: 'check' }), item({ due: '1405/09/20', amount: 9 })],
      [],
      '1405/12/29'
    );
    const w = buildWeek(items, today, today, value);
    expect(w.start).toBe('1405/09/07');
    expect(w.end).toBe('1405/09/13');
    expect(w.days[3]!.items.map((i) => i.amount)).toEqual([300, 200]);
    expect(w.toman).toBe(500);
    expect(w.usd).toBe(5);
    expect(w.byKind).toEqual({ installment: 300, check: 200, subscription: 0 });
  });

  it('overdue items show on today in the current week only', () => {
    const items = withSubscriptionRepeats([item({ due: '1405/08/20', amount: 50 })], [], '1405/12/29');
    const now = buildWeek(items, today, { jy: 1405, jm: 9, jd: 11 }, value);
    expect(now.days[4]!.items[0]).toMatchObject({ overdue: true, amount: 50 });
    expect(buildWeek(items, weekStartOf(today, 1), today, value).toman).toBe(0);
  });

  it('monthly subscription repeats into later weeks', () => {
    const sub = { id: 's', interval_number: 1, interval_period: 'month' } as Subscription;
    const items = withSubscriptionRepeats([item({ kind: 'subscription', id: 's', due: '1405/09/09', amount: 7 })], [sub], '1405/11/30');
    expect(items.map((i) => i.due)).toEqual(['1405/09/09', '1405/10/09', '1405/11/09']);
    expect(items.filter((i) => i.repeat)).toHaveLength(2);
    const w = buildWeek(items, weekStartOf({ jy: 1405, jm: 10, jd: 9 }), today, value);
    expect(w.toman).toBe(7);
  });
});
