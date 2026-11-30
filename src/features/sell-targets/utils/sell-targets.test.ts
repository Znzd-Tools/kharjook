import { describe, expect, it } from 'vitest';
import { activeProfitPctUsd, decide, isReached, progressOf } from './sell-targets';

const m = (priceUsd: number | null, profitPctUsd: number | null) => ({ priceUsd, profitPctUsd });

describe('sell targets (dollar only)', () => {
  it('active profit % in dollars', () => {
    expect(activeProfitPctUsd({ value: { usd: 20 }, cost: { usd: 200 }, available: true })).toBe(10);
    expect(activeProfitPctUsd({ value: { usd: 20 }, cost: { usd: 0 }, available: true })).toBeNull();
    expect(activeProfitPctUsd({ value: { usd: 20 }, cost: { usd: 100 }, available: false })).toBeNull();
  });

  it('reached: each kind', () => {
    expect(isReached('price_above', 100, m(100, null))).toBe(true);
    expect(isReached('price_above', 100, m(99.9, null))).toBe(false);
    expect(isReached('profit_pct', 10, m(null, 10.5))).toBe(true);
    expect(isReached('price_below', 80, m(79, null))).toBe(true);
    expect(isReached('loss_pct', 15, m(null, -16))).toBe(true);
    expect(isReached('loss_pct', 15, m(null, -14))).toBe(false);
    expect(isReached('price_above', 100, m(null, null))).toBe(false);
  });

  it('warns once, arms again only after a 3% move back', () => {
    expect(decide({ kind: 'price_above', value: 100, armed: true }, m(101, null), 1)).toBe('warn');
    // Fired; still near the target: nothing (no daily repeat).
    expect(decide({ kind: 'price_above', value: 100, armed: false }, m(98, null), 1)).toBe('none');
    expect(decide({ kind: 'price_above', value: 100, armed: false }, m(96.9, null), 1)).toBe('rearm');
    expect(decide({ kind: 'profit_pct', value: 10, armed: false }, m(null, 6.9), 1)).toBe('rearm');
    expect(decide({ kind: 'loss_pct', value: 15, armed: false }, m(null, -11), 1)).toBe('rearm');
  });

  it('no holding: never warns', () => {
    expect(decide({ kind: 'price_above', value: 100, armed: true }, m(500, null), 0)).toBe('none');
  });

  it('progress toward the target', () => {
    expect(progressOf('price_above', 100, m(50, null))).toBe(0.5);
    expect(progressOf('profit_pct', 10, m(null, -5))).toBe(0);
    expect(progressOf('price_below', 80, m(100, null))).toBe(0.8);
    expect(progressOf('loss_pct', 20, m(null, -10))).toBe(0.5);
  });
});
