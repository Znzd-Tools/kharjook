import { describe, expect, it } from 'vitest';
import { isOn, sanitizeChannels } from './notification-prefs';

describe('notification prefs', () => {
  it('defaults are on, but never on a channel the notification does not have', () => {
    expect(isOn(null, 'payments', 'telegram')).toBe(true);
    expect(isOn({}, 'backup', 'push')).toBe(false);
    expect(isOn({ monthly_review: { telegram: true } }, 'monthly_review', 'telegram')).toBe(false);
  });
  it('stored values win per channel', () => {
    const c = { payments: { push: false } };
    expect(isOn(c, 'payments', 'push')).toBe(false);
    expect(isOn(c, 'payments', 'telegram')).toBe(true);
  });
  it('sanitize drops removed keys, unknown keys and non-booleans', () => {
    expect(sanitizeChannels({ payments: { telegram: false, push: 'x' }, expense_reminder: { push: true } })).toEqual({ payments: { telegram: false } });
  });
});
