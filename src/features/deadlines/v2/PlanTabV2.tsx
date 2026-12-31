'use client';

/**
 * برنامه: one list of payments by date. Loans, cheques, subscriptions and
 * persons are managed from the «مدیریت» menu in the header.
 */
import { useState } from 'react';
import { Amount, Button, EmptyState } from '@/design-system';
import { CheckCircle2 } from '@/design-system/icons';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { addMonthPrefix } from '@/features/money-plan/utils/month-label';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { usePayments } from '../hooks/use-payments';
import { daysLeftLabel } from '../utils/timeline';
import { listEnd } from '../utils/payment-list';
import { PaymentRows } from './PaymentRows';

export function PlanTabV2() {
  const payments = usePayments();
  const { days, items, today, toToman } = payments;
  const [extraMonths, setExtraMonths] = useState(0);

  const first = listEnd(today);
  const month = addMonthPrefix(first.slice(0, 7), extraMonths);
  const shown = days.filter((d) => d.due <= `${month}/31`);
  const later = items.filter((i) => i.due > `${month}/31`);
  const nextMonth = later[0]?.due.slice(0, 7);
  const count = shown.reduce((s, d) => s + d.items.length, 0);
  const total = shown.reduce((s, d) => s + d.items.reduce((t, i) => t + toToman(i), 0), 0);
  const monthIndex = Number(month.slice(5, 7)) - 1;

  if (items.length === 0) {
    return (
      <div className="px-(--ds-gutter) pt-1">
        <div className="rounded-card bg-panel">
          <EmptyState icon={<CheckCircle2 />} title="پرداختی نداری" description="قسط، چک یا اشتراک را از «مدیریت» بساز." />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 px-(--ds-gutter) pt-1 pb-6">
      <section aria-label="جمع پرداخت‌ها" className="space-y-1 px-1">
        <p className="text-caption text-fg-subtle">
          تا آخر {JALALI_MONTHS[monthIndex]} · {count.toLocaleString('fa-IR')} پرداخت
        </p>
        <Amount value={total} size="hero" compact />
      </section>

      {shown.map((day) => (
        <section key={day.due} aria-label={dayLabel(day.due)} className="space-y-2">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h2 className="text-body font-semibold text-fg">
              {dayLabel(day.due)}{' '}
              <span className={day.daysLeft < 0 ? 'text-caption font-medium text-negative-ink' : 'text-caption font-medium text-fg-subtle'}>
                {daysLeftLabel(day.daysLeft)}
              </span>
            </h2>
            {day.entries.length > 1 && <Amount value={day.items.reduce((s, i) => s + toToman(i), 0)} size="xs" short tone="muted" />}
          </div>
          <PaymentRows entries={day.entries} payments={payments} />
        </section>
      ))}

      {nextMonth && (
        <Button
          variant="ghost"
          fullWidth
          onClick={() => {
            // Jump over months with no payment.
            let n = extraMonths + 1;
            while (addMonthPrefix(first.slice(0, 7), n) < nextMonth) n += 1;
            setExtraMonths(n);
          }}
        >
          {JALALI_MONTHS[Number(nextMonth.slice(5, 7)) - 1]} · {later.filter((i) => i.due.startsWith(nextMonth)).length.toLocaleString('fa-IR')} پرداخت
        </Button>
      )}
    </div>
  );
}
