'use client';

import { useMemo, useState } from 'react';
import {
  Amount,
  AreaChart,
  Banner,
  Button,
  Disclosure,
  Field,
  Input,
  Section,
  SegmentedControl,
  Skeleton,
  TopBar,
  toPersianDigits,
  usePrivacy,
} from '@/design-system';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import { latinizeDigits } from '@/shared/utils/latinize-digits';
import { todayJalaali } from '@/shared/utils/jalali';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { useLiquiditySettings } from '@/features/liquidity/hooks/use-liquidity-settings';
import { useRateHistories } from '@/features/rates/hooks/use-rate-histories';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { adjustedReturn, investmentGrowth } from '../utils/real-growth';

const percent = (v: number) =>
  v.toLocaleString('fa-IR', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });

export function GrowthReport() {
  const back = useSafeBack('/reports');
  const { assets, archivedAssets, transactions, dailyPrices, isDataSettled, dataFetchError } = useData();
  const { stored, update, ready } = useLiquiditySettings();
  const history = useRateHistories();
  const [range, setRange] = useState('12');
  const [unit, setUnit] = useState<'usd' | 'toman' | 'gold'>('usd');
  const [draft, setDraft] = useState<string | null>(null);
  const hidden = usePrivacy();
  const text = draft ?? String(stored.inflation ?? '');
  const annual = Number(latinizeDigits(text).replace('٫', '.').replace('−', '-'));
  const valid = text.trim() !== '' && Number.isFinite(annual) && annual > -100 && annual <= 10000;
  const data = useMemo(
    () =>
      investmentGrowth({
        assets: [...assets, ...archivedAssets],
        transactions,
        prices: dailyPrices,
        today: todayJalaali(),
        months: Number(range),
        usdAt: (date) => history.USD.at(date),
      }),
    [assets, archivedAssets, transactions, dailyPrices, history, range]
  );
  const adj = data.usd?.nominal != null && valid ? adjustedReturn(data.usd.nominal, annual, Number(range) / 12) : null;
  const points = data.points
    .filter((p) => p.valid && p[unit] != null)
    .map((p) => ({ key: p.date, label: dayLabel(p.date), value: p[unit]! }));
  const show = (v: number) => (hidden ? '••••' : percent(v));
  const balance = (v: number) =>
    unit === 'gold' ? (
      <span>{hidden ? '••••' : v.toLocaleString('fa-IR', { maximumFractionDigits: 3 })} گرم</span>
    ) : (
      <Amount value={v} currency={unit === 'usd' ? 'USD' : 'TOMAN'} size="sm" compact={unit === 'toman'} />
    );
  return (
    <>
      <TopBar title="رشد واقعی سرمایه" onBack={() => back()} />
      <div className="space-y-5 px-(--ds-gutter) py-4 pb-12">
        <SegmentedControl
          aria-label="بازه گزارش"
          value={range}
          onValueChange={setRange}
          options={[
            { value: '1', label: '۱ ماه' },
            { value: '3', label: '۳ ماه' },
            { value: '6', label: '۶ ماه' },
            { value: '12', label: '۱ سال' },
          ]}
        />
        {!ready || !isDataSettled ? (
          <Skeleton className="h-60 rounded-card" />
        ) : dataFetchError ? (
          <Banner tone="warning">داده‌ها کامل نیستند. دوباره تلاش کن.</Banner>
        ) : (
          <>
            <section className="space-y-3 rounded-card bg-panel p-4">
              <p className="text-caption text-fg-muted">
                {toPersianDigits(data.from)} تا {toPersianDigits(data.end)} · فقط سرمایه‌گذاری‌ها
              </p>
              <h2 className="text-callout">بازده واقعی دلاری</h2>
              <p
                className={
                  'text-headline font-extrabold ' +
                  (!adj ? 'text-fg-muted' : adj.real < 0 ? 'text-negative-ink' : 'text-positive-ink')
                }
              >
                {adj ? show(adj.real) : '—'}
              </p>
              <div className="flex flex-wrap justify-between gap-2 text-caption">
                <span>بازده دلاری {data.usd?.nominal != null ? show(data.usd.nominal) : '—'}</span>
                <span>تورم دوره {adj ? show(adj.periodInflation) : '—'}</span>
              </div>
              <Field
                label="تورم سالانه آمریکا (درصد)"
                hint="نرخ را خودت وارد کن. برای بازه کوتاه‌تر، معادل مرکب همان دوره محاسبه می‌شود."
              >
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="decimal"
                    aria-label="تورم سالانه آمریکا"
                    placeholder="مثلاً ۴"
                    value={text}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <Button
                    variant="secondary"
                    disabled={!valid || annual === stored.inflation}
                    onClick={() => {
                      update({ inflation: annual });
                      setDraft(null);
                    }}
                  >
                    ذخیره
                  </Button>
                </div>
              </Field>
              {text && !valid && (
                <p role="alert" className="text-caption text-negative-ink">
                  درصد معتبر بزرگ‌تر از منفی ۱۰۰ وارد کن.
                </p>
              )}
              {!data.usd ? (
                <Banner tone="warning">
                  برای بعضی دارایی‌ها قیمت یا مبلغ ورودی و خروجی کامل نیست. بازه کوتاه‌تری انتخاب کن.
                </Banner>
              ) : (
                data.usd.nominal == null && (
                  <p className="text-caption text-fg-muted">سرمایه کافی برای محاسبه بازده این بازه ثبت نشده.</p>
                )
              )}
            </section>
            <Section title="روند ارزش سرمایه">
              <SegmentedControl
                aria-label="واحد نمودار"
                value={unit}
                onValueChange={setUnit}
                options={[
                  { value: 'usd', label: 'دلار' },
                  { value: 'toman', label: 'تومان' },
                  { value: 'gold', label: 'گرم طلا' },
                ]}
              />
              {points.length >= 2 ? (
                <div className="space-y-2 rounded-card bg-panel p-4">
                  <AreaChart aria-label="ارزش سرمایه" data={points} formatValue={balance} height={140} />
                  <div className="flex justify-between text-caption">
                    {[points[0]!, points.at(-1)!].map((p) => (
                      <div key={p.key}>
                        {p.label} · {balance(p.value)}
                      </div>
                    ))}
                  </div>
                  {points.length < data.points.length && (
                    <p className="text-caption text-fg-muted">فقط تاریخ‌های دارای قیمت نمایش داده شده‌اند.</p>
                  )}
                </div>
              ) : (
                <p className="text-caption text-fg-muted">
                  {unit === 'gold' ? 'برای مقایسه، قیمت تاریخی طلای گرمی لازم است.' : 'تاریخچه قیمت کافی نیست.'}
                </p>
              )}
            </Section>
            {data.usd && data.toman && (
              <Section title="تغییر ارزش از کجا آمده؟">
                <div className="divide-y divide-line rounded-card bg-panel px-4">
                  {(
                    [
                      ['open', 'ابتدای دوره'],
                      ['net', 'خالص ورود سرمایه'],
                      ['gain', 'سود و زیان'],
                      ['close', 'پایان دوره'],
                    ] as const
                  ).map(([k, label]) => (
                    <div key={k} className="flex flex-wrap items-center justify-between gap-2 py-3 text-caption">
                      <span>{label}</span>
                      <div className="flex flex-col items-end">
                        <Amount
                          value={data.usd![k]}
                          currency="USD"
                          fractionDigits={2}
                          tone={k === 'gain' ? 'auto' : 'default'}
                          size="sm"
                        />
                        <Amount value={data.toman![k]} size="xs" compact tone="muted" />
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            <Disclosure title="روش محاسبه" summary="بازده وزنی و قدرت خرید">
              <p className="text-caption leading-6 text-fg-muted">
                فقط دارایی‌های داخل سبد با سود و زیان فعال. کیف پول‌ها خارج از محاسبه‌اند. خرید و فروش، ورود و خروج
                سرمایه محسوب می‌شوند. تبدیل داخلی بدون جابه‌جایی پول روی خالص ورود اثر ندارد. روش دیتز تعدیل‌شده
                جریان‌ها را از پایان روز ثبت تا پایان دوره وزن می‌دهد. برای بازده واقعی، ضریب رشد دلاری بر ضریب تورم
                تقسیم می‌شود.
              </p>
            </Disclosure>
            {data.estimated && (
              <p className="text-caption text-fg-muted">
                در بعضی تاریخ‌ها آخرین قیمت ثبت‌شده تا آن روز یا نرخ برآوردی به کار رفته است.
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}
