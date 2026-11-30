import { describe, expect, it } from 'vitest';
import type { Goal } from '@/shared/types/domain';
import { validateGoalSet } from './goal-validation';

const g = (p: Partial<Goal>): Goal => ({ id: Math.random().toString(), user_id: 'u', scope: 'asset', asset_id: null, target_kind: 'allocation_percent', target_quantity: null, target_percent: null, ...p });
const assets = [
  { id: 'gold', name: 'طلا' },
  { id: 'coin', name: 'سکه' },
  { id: 'usd', name: 'دلار' },
  { id: 'btc', name: 'بیت‌کوین' },
  { id: 'usdt', name: 'تتر' },
];
const basket = (p: Partial<Goal>) => g({ scope: 'basket', name: 'ریسکی', asset_ids: ['btc', 'usd'], target_percent: 40, ...p });

describe('validateGoalSet', () => {
  it('accepts a valid set', () => {
    expect(validateGoalSet([basket({}), basket({ name: 'فلز', asset_ids: ['gold', 'coin'], target_percent: 50 }), g({ asset_id: 'gold', target_percent: 30 })], assets)).toEqual([]);
  });
  it('sets over 100%', () => {
    expect(validateGoalSet([basket({ target_percent: 60 }), basket({ name: 'فلز', asset_ids: ['gold', 'coin'], target_percent: 50 })], assets)[0]).toContain('مجموعه‌ها');
  });
  it('assets over 100%', () => {
    expect(validateGoalSet([g({ asset_id: 'gold', target_percent: 70 }), g({ asset_id: 'usd', target_percent: 40 })], assets)[0]).toContain('دارایی‌ها');
  });
  it('a set needs two assets', () => {
    expect(validateGoalSet([basket({ asset_ids: ['btc'] })], assets)[0]).toContain('حداقل دو');
  });
  it('an asset in two sets', () => {
    const r = validateGoalSet([basket({}), basket({ name: 'دوم', asset_ids: ['btc', 'usdt'], target_percent: 10 })], assets);
    expect(r.some((x) => x.includes('بیت‌کوین') && x.includes('دو مجموعه'))).toBe(true);
  });
  it('asset goals inside a set above the set goal', () => {
    const r = validateGoalSet([basket({ target_percent: 20 }), g({ asset_id: 'btc', target_percent: 25 })], assets);
    expect(r.some((x) => x.includes('ریسکی'))).toBe(true);
  });
  it('duplicate goal', () => {
    expect(validateGoalSet([g({ asset_id: 'gold', target_percent: 10 }), g({ asset_id: 'gold', target_percent: 20 })], assets)).toContain('برای یک دارایی دو هدف از یک نوع ثبت شده است.');
  });
});
