import { describe, expect, it } from 'vitest';
import { resolvePaidDate } from './paid-date';

describe('resolvePaidDate', () => {
  const today = '1405/10/10';
  it('defaults to today, also when the due date is later', () => {
    expect(resolvePaidDate(undefined, today)).toBe(today);
  });
  it('accepts a past day and today', () => {
    expect(resolvePaidDate('1405/10/06', today)).toBe('1405/10/06');
    expect(resolvePaidDate(today, today)).toBe(today);
  });
  it('refuses a future day and bad input', () => {
    expect(resolvePaidDate('1405/10/12', today)).toBeNull();
    expect(resolvePaidDate('nope', today)).toBeNull();
  });
});
