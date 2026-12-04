import { describe, expect, it } from 'vitest';
import { monthFacts, type FactTx } from './month-facts';

const days = Array.from({ length: 30 }, (_, k) => `1405/08/${String(k + 1).padStart(2, '0')}`);
const tx = (d: number, toman: number, cat = 'cafe', note: string | null = null): FactTx => ({
  date_string: `1405/08/${String(d).padStart(2, '0')}`,
  toman,
  usd: toman / 100_000,
  categoryId: cat,
  note,
});
const names: Record<string, string> = { cafe: 'کافه', food: 'خوراک', car: 'ماشین' };
const base = {
  days,
  categoryName: (id: string) => names[id] ?? id,
  rootOf: (id: string) => (id === 'cafe' ? 'food' : id),
  goldGramToman: 10_000_000,
  usdRate: 100_000,
};

describe('month facts', () => {
  it('finds the biggest expense, priciest day, habit, free days and conversions', () => {
    const expenses = [...Array.from({ length: 6 }, (_, k) => tx(k + 1, 200_000)), tx(10, 5_000_000, 'car', 'تعویض لاستیک')];
    const f = monthFacts({ ...base, expenses, prevExpenses: [] }).join('\n');
    expect(f).toContain('«تعویض لاستیک»');
    expect(f).toContain('گران‌ترین روز: ۱۰/۸');
    expect(f).toContain('«کافه» ۶ بار');
    expect(f).toContain('۲۳ روز بدون خرج');
    expect(f).toContain('گرم طلا');
  });

  it('compares main categories with last month in dollars', () => {
    const f = monthFacts({ ...base, expenses: [tx(1, 6_000_000, 'cafe'), tx(2, 100_000, 'car')], prevExpenses: [tx(1, 1_000_000, 'cafe'), tx(2, 100_000, 'car')] }).join('\n');
    expect(f).toContain('«خوراک» ۵۰ دلار بیشتر از ماه قبل (۵۰۰٪)');
  });

  it('says so when nothing was spent', () => {
    expect(monthFacts({ ...base, expenses: [], prevExpenses: [] })).toEqual(['😶 این ماه هیچ هزینه‌ای ثبت نشد.']);
  });
});
