import { expect, it } from 'vitest';
import { makeTx } from '@/test/fixtures';
import type { Category } from '@/shared/types/domain';
import { monthlyExpenseChange } from './monthly-expense-change';

const today = { jy: 1404, jm: 1, jd: 1 };
const categories = [{ id: 'a', name: 'رستوران' }, { id: 'b', name: 'کافه' }] as Category[];
const expense = (date: string, amount: number | null, id = 'a') =>
  makeTx({ type: 'EXPENSE', date_string: date, amount_toman_at_time: amount, category_id: id });

it('compares equivalent dates across a Jalali year boundary and ignores future spending', () => {
  const rows = [expense('1403/12/01', 100), expense('1403/12/02', 50), expense('1404/01/01', 130), expense('1404/01/02', 500)];
  expect(monthlyExpenseChange(rows, categories, today)).toEqual({ name: 'رستوران', pct: 30 });
});

it('ranks comparable categories by absolute change and supports falling expenses', () => {
  const rows = [expense('1403/12/01', 100), expense('1404/01/01', 50), expense('1403/12/01', 1, 'b'), expense('1404/01/01', 4, 'b')];
  expect(monthlyExpenseChange(rows, categories, today)).toEqual({ name: 'رستوران', pct: -50 });
});

it('skips absent baselines and hides a comparison when a price is missing', () => {
  expect(monthlyExpenseChange([expense('1404/01/01', 10)], categories, today)).toBeNull();
  expect(monthlyExpenseChange([expense('1403/12/01', 100), expense('1404/01/01', null)], categories, today)).toBeNull();
});
