import { describe, expect, it } from 'vitest';
import { anomalyMessage, findSpendAnomalies, type AnomalyTx } from './spend-anomaly';

const cats = [
  { id: 'food', name: 'خوراک', parentId: null },
  { id: 'cafe', name: 'کافه', parentId: 'food' },
  { id: 'car', name: 'ماشین', parentId: null },
];

/** One expense per week for `weeks` weeks before the last 7 days. */
const history = (cat: string, toman: number, weeks = 8): AnomalyTx[] =>
  Array.from({ length: weeks }, (_, i) => ({ daysAgo: 8 + i * 7, categoryId: cat, toman }));

describe('spend anomaly', () => {
  it('flags a main category at 2x its usual week, rolled up from sub-categories', () => {
    const txs = [...history('food', 1_000_000), { daysAgo: 2, categoryId: 'cafe', toman: 2_500_000 }, { daysAgo: 3, categoryId: 'food', toman: 500_000 }];
    const [a] = findSpendAnomalies(txs, cats);
    expect(a?.categoryId).toBe('food');
    expect(a?.ratio).toBeCloseTo(3);
    expect(a?.topChild).toEqual({ name: 'کافه', toman: 2_500_000 });
  });

  it('ignores normal weeks, small extras and one-off categories', () => {
    expect(findSpendAnomalies([...history('food', 1_000_000), { daysAgo: 1, categoryId: 'food', toman: 1_500_000 }], cats)).toEqual([]);
    // 2x but only +200k
    expect(findSpendAnomalies([...history('food', 200_000), { daysAgo: 1, categoryId: 'food', toman: 400_000 }], cats)).toEqual([]);
    // only 2 active weeks of history: not a habit yet
    expect(findSpendAnomalies([...history('car', 1_000_000, 2), { daysAgo: 1, categoryId: 'car', toman: 9_000_000 }], cats)).toEqual([]);
  });

  it('does not count today and keeps at most 2, biggest ratio first', () => {
    expect(findSpendAnomalies([...history('food', 1_000_000), { daysAgo: 0, categoryId: 'food', toman: 9_000_000 }], cats)).toEqual([]);
    const txs = [
      ...history('food', 1_000_000),
      ...history('car', 1_000_000),
      { daysAgo: 1, categoryId: 'food', toman: 3_000_000 },
      { daysAgo: 1, categoryId: 'car', toman: 5_000_000 },
    ];
    expect(findSpendAnomalies(txs, cats).map((a) => a.categoryId)).toEqual(['car', 'food']);
  });

  it('message names the category and the usual amount', () => {
    const [a] = findSpendAnomalies([...history('food', 1_000_000), { daysAgo: 2, categoryId: 'food', toman: 3_000_000 }], cats);
    const m = anomalyMessage(a!, (t) => `${t} ت`);
    expect(m.telegram).toContain('خوراک');
    expect(m.title).toContain('۳ برابر');
  });
});
