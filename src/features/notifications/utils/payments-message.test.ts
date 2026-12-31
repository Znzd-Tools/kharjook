import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '@/features/deadlines/utils/timeline';
import { buildPaymentsMessage } from './payments-message';

const item = (id: string, daysLeft: number, amount: number, extra: Partial<TimelineItem> = {}): TimelineItem => ({
  key: `installment:${id}`, kind: 'installment', id, title: id, due: '1405/10/12', amount, currency: 'IRT', assetId: null,
  walletId: 'w', bucket: 'week', daysLeft, partial: false, installmentsLeft: 5, ...extra,
});
const build = (items: TimelineItem[], over: Partial<Parameters<typeof buildPaymentsMessage>[0]> = {}) =>
  buildPaymentsMessage({
    dateLabel: 'شنبه ۱۲ دی', items, reminderDays: () => [2], amountText: (x) => `${x.amount}`, toToman: (x) => x.amount,
    walletFor: (x) => x.walletId, walletName: () => 'بانکینو', shortage: new Map(), ...over,
  });

describe('buildPaymentsMessage', () => {
  it('is silent on a day with nothing to do', () => {
    expect(build([])).toBeNull();
    expect(build([item('a', 1, 10), item('b', 3, 10), item('c', 20, 10)])).toBeNull();
  });

  it('is sent for overdue, today and each reminder day', () => {
    for (const d of [-4, 0, 2]) expect(build([item('a', d, 10)])).toContain('• a');
  });

  it('sections in order, near days included, far ones not', () => {
    const text = build([item('late', -2, 10), item('now', 0, 10), item('soon', 3, 10), item('far', 9, 10)])!;
    const at = ['عقب‌افتاده', '• late', 'امروز', '• now', 'روزهای بعد', '• soon'].map((s) => text.indexOf(s));
    expect(at.every((p) => p > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).not.toContain('far');
  });

  it('marks the last installment only', () => {
    const text = build([item('a', 0, 10, { installmentsLeft: 1 }), item('b', 0, 10, { installmentsLeft: 2 })])!;
    expect(text.split('\n').filter((l) => l.includes('قسط آخر'))).toEqual([expect.stringContaining('• a')]);
  });

  it('adds up what one wallet lacks into one line', () => {
    const items = [item('a', 0, 10), item('b', 1, 10)];
    const text = build(items, { shortage: new Map([['installment:a', 4_000_000], ['installment:b', 6_000_000]]) })!;
    const lines = text.split('\n').filter((l) => l.includes('کم دارد'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/بانکینو ۱۰/);
  });
});
