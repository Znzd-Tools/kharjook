'use client';

import { useMemo, useState } from 'react';
import { Amount, Banner, BarChart, Button, Section, TopBar, toPersianDigits } from '@/design-system';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { useCashflowRows } from '@/features/dashboard/hooks/use-cashflow-rows';
import { addDays, formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { behavior } from '../utils/behavior';

export function WeeklyBehavior() {
  const back = useSafeBack('/reports');
  const { categories, dataFetchError, isDataSettled } = useData();
  const rows = useCashflowRows();
  const [offset, setOffset] = useState(0);
  const today = useMemo(() => addDays(todayJalaali(), -7 * offset), [offset]);
  const b = behavior(rows, categories, today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = formatJalaali(addDays(today, i - 6));
    return { key, label: dayLabel(key), value: b.daily.get(key) ?? 0 };
  });
  const peak = days.reduce((a, x) => (a.value > x.value ? a : x));
  return (
    <>
      <TopBar title="رفتار خرج هفتگی" onBack={() => back()} />
      <div className="space-y-5 px-(--ds-gutter) py-4 pb-12">
        <div className="flex items-center justify-between text-caption">
          <Button variant="link" size="sm" onClick={() => setOffset(offset + 1)}>
            هفته قبل
          </Button>
          {dayLabel(b.from)} تا {dayLabel(b.until)}
          <Button variant="link" size="sm" disabled={!offset} onClick={() => setOffset(offset - 1)}>
            هفته بعد
          </Button>
        </div>
        {dataFetchError || b.missing > 0 ? (
          <Banner tone="warning">بخشی از هزینه‌ها بدون قیمت یا در دسترس نیست. جمع زیر ناقص است.</Banner>
        ) : null}
        <div className="space-y-3 rounded-card bg-panel p-4">
          <p className="text-caption text-fg-muted">هزینه ۷ روز · {toPersianDigits(b.count)} تراکنش</p>
          <Amount size="lg" value={b.total} />
          <p className="text-caption">
            در مقایسه با {dayLabel(b.before)} تا {dayLabel(b.priorEnd)}،{' '}
            {b.total === b.previous ? (
              'بدون تغییر'
            ) : (
              <>
                <Amount size="sm" value={Math.abs(b.total - b.previous)} /> {b.total > b.previous ? 'بیشتر' : 'کمتر'}
              </>
            )}
          </p>
          <BarChart data={days} aria-label="هزینه روزانه" formatValue={(v) => <Amount size="xs" value={v} compact />} />
          {peak.value > 0 && (
            <p className="text-caption">
              پرخرج‌ترین روز {peak.label} با <Amount size="xs" value={peak.value} /> بود.
            </p>
          )}
        </div>
        <Section title="چه چیزی تغییر کرد؟">
          {!b.changes.length && isDataSettled && <p className="text-caption">در این دو هفته هزینه‌ای ثبت نشده است.</p>}
          <div className="divide-y divide-line">
            {b.changes.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>{c.name}</span>
                <div className="text-end">
                  <Amount value={c.now} size="sm" />
                  <p className="text-caption text-fg-muted">
                    {c.pct == null ? (
                      'بدون سابقه در هفته قبل'
                    ) : c.delta === 0 ? (
                      'بدون تغییر'
                    ) : (
                      <>
                        {toPersianDigits(Math.abs(c.pct))}٪ {c.delta > 0 ? 'بیشتر' : 'کمتر'} ·{' '}
                        <Amount size="xs" value={Math.abs(c.delta)} compact />
                      </>
                    )}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </>
  );
}
