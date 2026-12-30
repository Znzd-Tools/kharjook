import { describe, expect, it } from 'vitest';
import { toUsdInput } from './usd-input';

describe('toUsdInput', () => {
  it('keeps the value of a cheap share held in large quantity', () => {
    const usd = Number(toUsdInput(2499 / 295852));
    expect(36513 * usd).toBeCloseTo((36513 * 2499) / 295852, 2);
    expect(Math.round(usd * 295852)).toBe(2499);
  });

  it('formats plainly, without exponents or trailing zeros', () => {
    expect(toUsdInput(1)).toBe('1');
    expect(toUsdInput(1200)).toBe('1200');
    expect(toUsdInput(1.063)).toBe('1.063');
    expect(toUsdInput(48597.02)).toBe('48597.02');
    expect(toUsdInput(0.00000012)).toBe('0.00000012');
  });

  it('is empty for a missing price', () => {
    expect(toUsdInput(0)).toBe('');
    expect(toUsdInput(NaN)).toBe('');
  });
});
