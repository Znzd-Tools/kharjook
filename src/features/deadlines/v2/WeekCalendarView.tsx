'use client';

/**
 * Weekly calendar of fixed payments (installments, payable cheques,
 * subscriptions). No estimates: only what is certain. Week total in Toman
 * and dollars; overdue items sit on today.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Amount, Avatar, Badge, BarChart, Button, IconButton, List, ListRow, Skeleton, Text, cn } from '@/design-system';
import { ChevronLeft, ChevronRight, FileText, Landmark, Zap } from '@/design-system/icons';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { JALALI_MONTHS, todayJalaali, formatJalaali } from '@/shared/utils/jalali';
import { tomanPerUnit } from '@/shared/utils/currency-conversion';
import { assetDecimals, formatAssetAmount } from '@/shared/utils/format-asset-amount';
import { useMoneyPlanData } from '@/features/money-plan/hooks/use-money-plan-data';
import { buildTimeline, type TimelineItem } from '../utils/timeline';
import { buildWeek, weekStartOf, withSubscriptionRepeats } from '../utils/week-calendar';
import { DeadlineAmount } from './DeadlineAmount';

const KIND = {
  installment: { icon: <Landmark />, tone: 'sky' as const, label: 'قسط', hub: '/deadlines/loans' },
  check: { icon: <FileText />, tone: 'peach' as const, label: 'چک', hub: '/deadlines/checks' },
  subscription: { icon: <Zap />, tone: 'lemon' as const, label: 'اشتراک', hub: '/deadlines/subscriptions' },
};
const WEEKDAY = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
/** How far ahead you can go (weeks). */
const MAX_AHEAD = 12;

const fa = (n: number) => n.toLocaleString('fa-IR');

export function WeekCalendarView() {
  const { checks, activeSubscriptions, assets, currencyRates } = useData();
  const { usdRate, currencyMode } = useUI();
  const { loans, installments, isLoading } = useMoneyPlanData();
  const today = useMemo(() => todayJalaali(), []);
  const todayStr = formatJalaali(today);
  const [offset, setOffset] = useState(0);

  const all = useMemo(() => {
    // Installments of live loans only (a deleted loan keeps its rows).
    const loanById = new Map(loans.map((l) => [l.id, l]));
    const items = buildTimeline(
      {
        checks,
        subscriptions: activeSubscriptions,
        installments: installments
          .filter((i) => loanById.has(i.loan_id))
          .map((i) => {
            const l = loanById.get(i.loan_id)!;
            return { ...i, loanTitle: l.title, loanCurrency: l.currency, loanAssetId: l.asset_id, loanWalletId: l.default_wallet_id ?? l.auto_income_wallet_id };
          }),
      },
      today
    );
    const until = formatJalaali(weekStartOf(today, MAX_AHEAD + 1));
    return withSubscriptionRepeats(items, activeSubscriptions, until);
  }, [loans, installments, checks, activeSubscriptions, today]);

  const value = useMemo(() => {
    const assetById = new Map(assets.map((a) => [a.id, a]));
    return (it: TimelineItem) => {
      if (it.assetId) {
        const a = assetById.get(it.assetId);
        const toman = it.amount * Number(a?.price_toman ?? 0);
        const usd = Number(a?.price_usd) > 0 ? it.amount * Number(a!.price_usd) : usdRate > 0 ? toman / usdRate : 0;
        return { toman, usd };
      }
      const toman = it.currency === 'USD' && usdRate > 0 ? it.amount * usdRate : it.amount * tomanPerUnit(it.currency, currencyRates);
      return { toman, usd: it.currency === 'USD' ? it.amount : usdRate > 0 ? toman / usdRate : 0 };
    };
  }, [assets, currencyRates, usdRate]);

  const week = useMemo(() => buildWeek(all, weekStartOf(today, offset), today, value), [all, today, offset, value]);
  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const first = week.days[0]!.jd;
  const last = week.days[6]!.jd;
  const rangeLabel =
    first.jm === last.jm
      ? `${fa(first.jd)} تا ${fa(last.jd)} ${JALALI_MONTHS[first.jm - 1]}`
      : `${fa(first.jd)} ${JALALI_MONTHS[first.jm - 1]} تا ${fa(last.jd)} ${JALALI_MONTHS[last.jm - 1]}`;
  const title = offset === 0 ? 'این هفته' : offset === 1 ? 'هفته‌ی بعد' : `${fa(offset)} هفته بعد`;
  const count = week.days.reduce((s, d) => s + d.items.length, 0);
  const show = (toman: number) => (currencyMode === 'USD' && usdRate > 0 ? toman / usdRate : toman);

  if (isLoading) {
    return (
      <div className="space-y-3 px-(--ds-gutter) pt-1">
        <Skeleton className="h-36 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-4 px-(--ds-gutter) pt-1 pb-8">
      {/* Week switcher. RTL: the right arrow goes back, the left goes forward. */}
      <div className="flex items-center justify-between gap-2">
        <IconButton aria-label="هفته‌ی قبل" icon={<ChevronRight />} variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))} />
        <div className="text-center">
          <p className="text-callout font-semibold text-fg">{title}</p>
          <p className="text-caption text-fg-subtle">{rangeLabel}</p>
        </div>
        <IconButton aria-label="هفته‌ی بعد" icon={<ChevronLeft />} variant="ghost" disabled={offset >= MAX_AHEAD} onClick={() => setOffset((o) => Math.min(MAX_AHEAD, o + 1))} />
      </div>
      {offset > 0 && (
        <div className="flex justify-center">
          <Button variant="link" size="sm" onClick={() => setOffset(0)}>
            برگشت به این هفته
          </Button>
        </div>
      )}

      <section aria-label="جمع پرداخت‌های هفته" className="space-y-3 rounded-card bg-panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <Text variant="caption" tone="subtle">
              جمع پرداخت‌های قطعی
            </Text>
            <Amount value={week.toman} currency="TOMAN" size="lg" compact />
            <span className="block text-caption text-fg-muted">
              ≈ <Amount value={week.usd} currency="USD" size="xs" />
            </span>
          </div>
          <Badge tone={count ? 'accent' : 'neutral'}>{count ? `${fa(count)} پرداخت` : 'بدون پرداخت'}</Badge>
        </div>
        {count > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => (
              <div key={k} className="rounded-control bg-sunken p-2">
                <span className="block text-micro text-fg-subtle">{KIND[k].label}</span>
                <Amount value={show(week.byKind[k])} currency={currencyMode} size="xs" compact />
              </div>
            ))}
          </div>
        )}
        {count > 0 && (
          <BarChart
            aria-label="جمع پرداخت هر روز هفته"
            height={72}
            activeKey={week.days.find((d) => d.date === todayStr)?.date}
            data={week.days.map((d, i) => ({ key: d.date, label: SHORT[i]!, value: show(d.toman) }))}
            formatValue={(v) => <Amount value={v} currency={currencyMode} size="xs" compact />}
          />
        )}
      </section>

      <ol className="space-y-3">
        {week.days.map((d, i) => {
          const isToday = d.date === todayStr;
          const past = d.date < todayStr;
          return (
            <li key={d.date} aria-label={`${WEEKDAY[i]} ${fa(d.jd.jd)} ${JALALI_MONTHS[d.jd.jm - 1]}`}>
              <div className={cn('mb-1.5 flex items-center justify-between gap-2 px-1', past && 'opacity-50')}>
                <span className="flex items-center gap-2">
                  <span className={cn('text-callout font-semibold', isToday ? 'text-accent-ink' : 'text-fg')}>{WEEKDAY[i]}</span>
                  <span className="text-caption text-fg-subtle">
                    {fa(d.jd.jd)} {JALALI_MONTHS[d.jd.jm - 1]}
                  </span>
                  {isToday && <Badge tone="accent">امروز</Badge>}
                </span>
                {d.items.length > 0 && <Amount value={show(d.toman)} currency={currencyMode} size="xs" compact />}
              </div>
              {d.items.length === 0 ? (
                <p className={cn('rounded-card border border-dashed border-line px-4 py-2.5 text-caption text-fg-subtle', past && 'opacity-50')}>پرداختی نیست</p>
              ) : (
                <List>
                  {d.items.map((it) => {
                    const meta = KIND[it.kind];
                    const asset = it.assetId ? assetById.get(it.assetId) : undefined;
                    return (
                      <ListRow
                        key={it.key}
                        render={<Link href={meta.hub} />}
                        leading={<Avatar size="sm" tone={meta.tone} fallback={meta.icon} />}
                        title={it.title}
                        subtitle={
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {meta.label}
                            {it.overdue && <Badge tone="negative">عقب‌افتاده · {it.due.slice(5)}</Badge>}
                            {it.partial && <Badge tone="warning">باقی‌مانده</Badge>}
                            {it.repeat && <Badge tone="neutral">تکرار</Badge>}
                          </span>
                        }
                        trailing={
                          asset ? (
                            <span className="text-end text-callout text-fg tabular">
                              {formatAssetAmount(it.amount, assetDecimals(asset))} {asset.unit}
                            </span>
                          ) : (
                            <DeadlineAmount value={it.amount} currency={it.currency} />
                          )
                        }
                        trailingSubtitle={
                          it.assetId || it.currency !== 'IRT' ? <Amount value={show(it.toman)} currency={currencyMode} size="xs" compact /> : undefined
                        }
                      />
                    );
                  })}
                </List>
              )}
            </li>
          );
        })}
      </ol>
      <Text variant="caption" tone="subtle" className="block">
        فقط پرداخت‌های قطعی: قسط وام‌ها، چک‌های پرداختی (بدون چک ضمانت) و اشتراک‌ها. مبلغ وام‌های ارزی و دارایی با نرخ و قیمت امروز.
      </Text>
    </div>
  );
}
