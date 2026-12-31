import { describe, expect, it } from 'vitest';
import { DEFAULT_SHORTCUTS, MAX_SHORTCUTS, normalizeShortcuts, SHORTCUTS } from './shortcuts';

describe('normalizeShortcuts', () => {
  it('keeps the stored order and drops screens that no longer exist', () => {
    expect(normalizeShortcuts(['prices', 'calendar', 'places', 'budget', 'prices'])).toEqual(['prices', 'places']);
  });

  it('gives the default only when nothing is stored; an empty list stays empty', () => {
    expect(normalizeShortcuts(undefined)).toEqual(DEFAULT_SHORTCUTS);
    expect(normalizeShortcuts([])).toEqual([]);
  });

  it('never returns more than the maximum', () => {
    expect(normalizeShortcuts(SHORTCUTS.map((s) => s.key))).toHaveLength(MAX_SHORTCUTS);
  });
});
