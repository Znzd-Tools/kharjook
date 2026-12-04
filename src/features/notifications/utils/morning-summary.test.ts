import { describe, expect, it } from 'vitest';
import { morningSummaryLines, morningSummaryPush, type MorningSummaryInput } from './morning-summary';

const base: MorningSummaryInput = {
  dateLabel: 'شنبه ۱۵ آذر',
  showToman: true,
  showUsd: true,
  worth: { toman: 2_600_000_000, usd: 25_000, usdChangePct: 1.2 },
  yesterday: { expenseCount: 3, expenseToman: 1_500_000, expenseUsd: 14 },
  month: { expenseToman: 30_000_000, expenseUsd: 290, incomeToman: 80_000_000, incomeUsd: 780 },
  prices: { updated: 9, usdRate: 103_000, failed: [] },
  upcoming: { count: 2, toman: 17_000_000, nearest: { title: 'قسط «وام مسکن»', days: 1 } },
};

describe('morning summary', () => {
  it('builds one line per topic, with the price line folded in', () => {
    const lines = morningSummaryLines(base);
    expect(lines[0]).toBe('☀️ خلاصه صبح · شنبه ۱۵ آذر');
    expect(lines.join('\n')).toContain('دیروز +۱٫۲٪ دلاری');
    expect(lines.join('\n')).toContain('۳ هزینه');
    expect(lines.join('\n')).toContain('نزدیک‌ترین: قسط «وام مسکن» فردا');
    expect(lines.at(-1)).toContain('۹ قیمت به‌روز شد');
    expect(lines).toHaveLength(6);
  });

  it('skips empty parts and respects the currency switches', () => {
    const lines = morningSummaryLines({ ...base, showUsd: false, prices: null, upcoming: { count: 0, toman: 0, nearest: null }, yesterday: { expenseCount: 0, expenseToman: 0, expenseUsd: 0 } });
    expect(lines).toHaveLength(4);
    expect(lines.join('\n')).toContain('هزینه‌ای ثبت نشد');
    expect(lines.join('\n')).not.toContain('$');
  });

  it('push is one short line', () => {
    const p = morningSummaryPush(base);
    expect(p.title).toContain('خلاصه صبح');
    expect(p.body).toContain('۲ سررسید تا ۷ روز');
  });
});
