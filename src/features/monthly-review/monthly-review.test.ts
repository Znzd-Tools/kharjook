import { describe, expect, it } from 'vitest';
import { buildMonthlyReview, previousMonth, reviewLines, snapshotAt } from './monthly-review';

const snap = (d: string, total: number, assets: Record<string, [number, number]> = {}) => ({
  date_string: d,
  total_usd: total,
  by_asset: Object.fromEntries(Object.entries(assets).map(([k, [qty, usd]]) => [k, { qty, usd }])),
});

describe('monthly review', () => {
  it('previous month range (and across the year)', () => {
    expect(previousMonth(1405, 9)).toMatchObject({ start: '1405/08/01', end: '1405/08/30', before: '1405/07/30' });
    expect(previousMonth(1405, 1)).toMatchObject({ start: '1404/12/01', before: '1404/11/30' });
    expect(previousMonth(1405, 2)).toMatchObject({ start: '1405/01/01', end: '1405/01/31', before: '1404/12/29' });
  });

  it('snapshot at a date = newest on or before', () => {
    const rows = [snap('1405/07/28', 1), snap('1405/07/30', 2), snap('1405/08/02', 3)];
    expect(snapshotAt(rows, '1405/07/31')?.total_usd).toBe(2);
    expect(snapshotAt(rows, '1405/07/01')).toBeNull();
  });

  it('wealth, spending and best / worst by USD price (not by buys)', () => {
    const range = previousMonth(1405, 9);
    const r = buildMonthlyReview({
      range,
      snapshots: [
        snap('1405/07/30', 1000, { gold: [10, 500], btc: [1, 400], usdt: [100, 100] }),
        // gold: bought 10 more and price +10% → only +10% counts.
        snap('1405/08/30', 1200, { gold: [20, 1100], btc: [1, 300], usdt: [100, 100] }),
      ],
      spendUsd: 330,
      prevSpendUsd: 300,
    });
    expect(r.wealth).toEqual({ from: 1000, to: 1200, pct: 20 });
    expect(r.spend.pct).toBeCloseTo(10);
    expect(r.best).toMatchObject({ assetId: 'gold' });
    expect(r.best!.pct).toBeCloseTo(10);
    expect(r.worst).toMatchObject({ assetId: 'btc', pct: -25 });
    const lines = reviewLines(r, (id) => ({ gold: 'طلا', btc: 'بیت‌کوین' })[id] ?? id);
    expect(lines[0]).toContain('آبان');
    expect(lines.join('\n')).toContain('طلا');
  });

  it('no snapshot in the month: no wealth line', () => {
    const r = buildMonthlyReview({ range: previousMonth(1405, 9), snapshots: [snap('1405/06/10', 5)], spendUsd: 0, prevSpendUsd: null });
    expect(r.wealth).toBeNull();
    expect(r.spend.pct).toBeNull();
  });
});
