'use client';

import { useState } from 'react';
import {
  Amount,
  AmountField,
  Banner,
  Button,
  Calendar,
  DateField,
  Field,
  Input,
  Section,
  SegmentedControl,
  Sheet,
  Skeleton,
  useConfirm,
} from '@/design-system';
import { useLiquiditySettings } from '@/features/liquidity/hooks/use-liquidity-settings';
import { useForecast } from '@/features/liquidity/hooks/use-forecast';
import { planSchema, type Plan } from '@/features/liquidity/utils/forecast';
import { formatJalaali, formatJalaaliHuman, parseJalaali, todayJalaali } from '@/shared/utils/jalali';
import { WeekCalendarView } from './WeekCalendarView';

export function FinancialCalendar({ monthly }: { monthly: boolean }) {
  const [view, setView] = useState(monthly ? 'month' : 'week');
  return (
    <>
      <div className="mx-(--ds-gutter) mb-4">
        <SegmentedControl
          aria-label="نمای تقویم"
          value={view}
          onValueChange={setView}
          options={[
            { value: 'week', label: 'پرداخت‌های هفته' },
            { value: 'month', label: 'ماه و پیش‌بینی' },
          ]}
        />
      </div>
      {view === 'week' ? <WeekCalendarView /> : <Month />}
    </>
  );
}

function Month() {
  const { settings, update, ready } = useLiquiditySettings();
  const { result, error, today } = useForecast(settings, undefined, 398);
  const [selected, select] = useState(todayJalaali);
  const [editing, edit] = useState<Plan | null>(null);
  const confirm = useConfirm();
  if (error) return <Banner tone="warning">پیش‌بینی در دسترس نیست. صفحه را تازه کن.</Banner>;
  if (!ready || !result) return <Skeleton className="h-72 rounded-card" />;
  const { calendar } = result;
  const selectedDay = calendar.find((d) => d.date === formatJalaali(selected));
  const marks: Record<string, 'negative' | 'warning' | 'positive' | 'accent'> = {};
  for (const day of calendar) {
    if (!day.events.length) continue;
    const d = parseJalaali(day.date)!;
    marks[[d.jy, d.jm, d.jd].join('/')] =
      day.balance < 0 || day.shortages.length
        ? 'negative'
        : day.events.some((e) => e.delta < 0)
          ? 'warning'
          : 'positive';
  }
  const trouble = calendar.find((d) => d.balance < 0 || d.shortages.length);
  const plans = settings.plans ?? [];
  return (
    <div className="space-y-5 px-(--ds-gutter) pb-8">
      {trouble && (
        <Banner
          tone="warning"
          title={'کسری در ' + formatJalaaliHuman(parseJalaali(trouble.date)!)}
          action={
            <Button variant="link" size="sm" onClick={() => select(parseJalaali(trouble.date)!)}>
              مشاهده
            </Button>
          }
        >
          {trouble.shortages.join('، ') || 'مجموع کیف‌های تومانی'}
        </Banner>
      )}
      <div className="rounded-card bg-panel p-3">
        <Calendar
          key={selected.jy + '-' + selected.jm}
          value={selected}
          marks={marks}
          onValueChange={select}
          onMonthChange={(date) => select(date.jy === today.jy && date.jm === today.jm ? today : date)}
        />
        <div className="flex justify-around text-caption">
          <span className="text-positive-ink">درآمد</span>
          <span className="text-warning-ink">پرداخت</span>
          <span className="text-negative-ink">کسری</span>
        </div>
      </div>
      <Section title={formatJalaaliHuman(selected)}>
        {!selectedDay ? (
          <p className="text-caption">پیش‌بینی از امروز تا یک سال آینده در دسترس است.</p>
        ) : (
          <div className="divide-y divide-line rounded-card bg-panel px-4">
            <div className="flex flex-wrap justify-between gap-2 py-4">
              <span>مانده پایان روز</span>
              <Amount value={selectedDay.balance} tone={selectedDay.balance < 0 ? 'negative' : 'default'} size="md" />
            </div>
            {selectedDay.shortages.length > 0 && (
              <p className="py-2 text-negative-ink">کسری حساب {selectedDay.shortages.join('، ')}</p>
            )}
            {selectedDay.events.length === 0 && (
              <p className="py-3 text-caption text-fg-muted">رویدادی برای این روز ثبت نشده.</p>
            )}
            {selectedDay.events.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 break-words">
                  {e.name}
                  <p className="text-caption text-fg-muted">{e.note}</p>
                </div>
                {e.delta !== 0 && <Amount signed tone="auto" size="sm" value={e.delta} />}
                {e.planId && (
                  <Button
                    size="sm"
                    variant="link"
                    onClick={() =>
                      update({
                        plans: plans.map((p) =>
                          p.id === e.planId ? { ...p, skipped: [...(p.skipped ?? []), e.date] } : p
                        ),
                      })
                    }
                  >
                    رد این نوبت
                  </Button>
                )}
              </div>
            ))}
            {plans
              .filter((p) => p.skipped?.includes(selectedDay.date))
              .map((p) => (
                <Button
                  key={p.id}
                  variant="link"
                  onClick={() =>
                    update({
                      plans: plans.map((x) =>
                        x.id === p.id ? { ...x, skipped: x.skipped?.filter((s) => s !== selectedDay.date) } : x
                      ),
                    })
                  }
                >
                  برگرداندن {p.name}
                </Button>
              ))}
          </div>
        )}
        <p className="text-caption text-fg-muted">
          برآورد مجموع کیف‌های تومانی با قلک‌ها، بر اساس پرداخت‌های باز، تراکنش‌های آینده و درآمدهای برنامه‌ریزی‌شده.
          خرج‌های پیش‌بینی‌نشده لحاظ نمی‌شوند.
        </p>
      </Section>
      <Section
        title="تراکنش‌های دوره‌ای"
        action={
          <Button
            size="sm"
            variant="link"
            onClick={() =>
              edit({
                id: crypto.randomUUID(),
                start: formatJalaali(selected),
                interval: 'month',
                amount: 0,
                income: false,
                name: '',
              })
            }
          >
            افزودن
          </Button>
        }
      >
        <p className="text-caption text-fg-muted">
          فقط برای پیش‌بینی. اگر یک هزینه را قبلاً قسط یا اشتراک تعریف کرده‌ای، دوباره اضافه نکن. ثبت با همان تاریخ،
          مبلغ و یادداشتِ هم‌نام جایگزین پیش‌بینی می‌شود. در غیر این صورت نوبت را دستی رد کن.
        </p>
        {plans.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="secondary" onClick={() => edit(p)}>
              {p.name}
            </Button>
            <Amount value={p.amount * (p.income ? 1 : -1)} size="sm" signed tone="auto" />
            <Button
              variant="link"
              size="sm"
              onClick={async () => {
                if (await confirm({ title: 'حذف برنامه «' + p.name + '»؟', tone: 'danger', confirmLabel: 'حذف' }))
                  update({ plans: plans.filter((x) => x.id !== p.id) });
              }}
            >
              حذف
            </Button>
          </div>
        ))}
      </Section>
      {editing && (
        <PlanSheet
          initial={editing}
          close={() => edit(null)}
          save={(p) => {
            update({ plans: [...plans.filter((x) => x.id !== p.id), p] });
            select(parseJalaali(p.start)!);
            edit(null);
          }}
        />
      )}
    </div>
  );
}

function PlanSheet({ initial, close, save }: { initial: Plan; close: () => void; save: (p: Plan) => void }) {
  const [name, setName] = useState(initial.name);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : '');
  const [start, setStart] = useState(initial.start);
  const [income, setIncome] = useState(initial.income);
  const [interval, setInterval] = useState(initial.interval);
  const parsed = planSchema.safeParse({ ...initial, name, start, amount: Number(amount), income, interval });
  return (
    <Sheet
      title="برنامه دوره‌ای"
      open
      onOpenChange={(o) => {
        if (!o) close();
      }}
    >
      <div className="space-y-4">
        <SegmentedControl
          aria-label="نوع برنامه"
          value={income ? 'in' : 'out'}
          onValueChange={(s) => setIncome(s === 'in')}
          options={[
            { value: 'in', label: 'درآمد' },
            { value: 'out', label: 'هزینه' },
          ]}
        />
        <Field label="عنوان">
          <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="مبلغ به تومان">
          <AmountField value={amount} onValueChange={setAmount} />
        </Field>
        <Field label="اولین نوبت">
          <DateField value={start} onValueChange={setStart} quickChips={false} />
        </Field>
        <SegmentedControl
          aria-label="تکرار"
          value={interval}
          onValueChange={setInterval}
          options={[
            { value: 'week', label: 'هفتگی' },
            { value: 'month', label: 'ماهانه' },
            { value: 'year', label: 'سالانه' },
          ]}
        />
        <Button fullWidth disabled={!parsed.success} onClick={() => parsed.success && save(parsed.data)}>
          ذخیره برنامه
        </Button>
      </div>
    </Sheet>
  );
}
