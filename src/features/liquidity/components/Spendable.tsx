'use client';

import Link from 'next/link';
import { Amount, Banner, Button, Disclosure, Skeleton } from '@/design-system';
import { useForecast } from '../hooks/use-forecast';
import type { StoredLiquiditySettings } from '../hooks/use-liquidity-settings';
import type { ExpectedIncome } from '../utils/liquidity-check';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';

export function Spendable({
  settings,
  incomes,
  children,
}: {
  children: React.ReactNode;
  settings: StoredLiquiditySettings & { salaryLagDays: number };
  incomes?: ExpectedIncome[];
}) {
  const { result: r, error } = useForecast(settings, incomes);
  if (error) return <Banner tone="warning">مانده قابل خرج در دسترس نیست. اتصال را بررسی و صفحه را تازه کن.</Banner>;
  if (!r) return <Skeleton className="h-28 rounded-card" />;
  return (
    <section aria-label="پول قابل خرج" className="space-y-3 rounded-card bg-panel p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-callout font-semibold">تا حقوق بعدی · {dayLabel(r.salary)}</h2>
        <Button size="sm" variant="link" nativeButton={false} render={<Link href="/calendar?view=month" />}>
          تقویم مالی
        </Button>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          {r.free < 0 ? 'کسری ' : 'قابل خرج '}
          <Amount value={Math.abs(r.free)} tone={r.free < 0 ? 'negative' : 'positive'} size="md" />
        </span>
        <span className="text-caption text-fg-muted">
          روزی <Amount value={r.daily} size="sm" />
        </span>
      </div>
      <Disclosure title="جزئیات محاسبه" summary={r.count.toLocaleString('fa-IR') + ' روز'}>
        <dl className="space-y-2 text-caption">
          {(
            [
              ['موجودی کیف‌های تومانی', r.opening],
              ['کنار گذاشته در قلک‌ها', r.reserved],
              ['تعهدات و خروجی‌های پیش رو', r.obligations],
            ] as const
          ).map(([title, n]) => (
            <div key={title} className="flex justify-between">
              <dt>{title}</dt>
              <dd>
                <Amount value={n} size="xs" />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-caption text-fg-muted">
          تا شب قبل از حقوق، با احتساب معوقه‌ها. درآمد احتمالی، ارز، دارایی و تعهدات غیرتومانی در این عدد نمی‌آیند.
        </p>
        {children}
      </Disclosure>
    </section>
  );
}
