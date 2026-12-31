'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Amount, Avatar, Banner, EmptyState, List, Section, SegmentedControl } from '@/design-system';
import { Coins, TrendingUp } from '@/design-system/icons';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { NetWorthTrend, useSnapshots } from '@/features/portfolio-history/components/NetWorthTrend';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { assetValueFor, buildPnlSummary, percentOf, VIEW_LABEL, type PnlView } from '../utils/pnl-summary';
import { PnlPair } from './PnlPair';

const VIEWS: PnlView[] = ['active', 'year', 'allTime'];

/** One range for the whole page: totals in both currencies, then each asset. */
export function PnlScreen() {
  const params = useSearchParams();
  const [view, setView] = useState<PnlView>(() => VIEWS.find((v) => v === params.get('view')) ?? 'active');
  const { assets, transactions, dailyPrices } = useData();
  const { usdRate } = useUI();
  const snapshots = useSnapshots();
  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);

  const summary = useMemo(
    () => buildPnlSummary(assets, transactions, dailyPrices, usdRate, todayStr),
    [assets, transactions, dailyPrices, usdRate, todayStr]
  );
  const total = summary[view];
  // Biggest dollar effect first, gain or loss.
  const rows = summary.rows
    .filter((r) => r.pnl.included)
    .map((r) => ({ asset: r.asset, value: assetValueFor(r.pnl, view) }))
    .filter((r) => Math.abs(r.value.toman) > 0.5 || Math.abs(r.value.usd) > 0.5)
    .sort((a, b) => Math.abs(b.value.usd) - Math.abs(a.value.usd) || Math.abs(b.value.toman) - Math.abs(a.value.toman));

  const incomplete = summary.missingPriceCount || (view === 'year' ? summary.yearPartialCount : 0);

  return (
    <div className="space-y-5 px-(--ds-gutter) pt-1 pb-8">
      <SegmentedControl aria-label="بازه سود و زیان" value={view} onValueChange={setView} options={VIEWS.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} />

      <section aria-label="سود و زیان" className="space-y-2">
        <PnlPair value={total.value} percent={view === 'active' ? { toman: percentOf(total, 'toman'), usd: percentOf(total, 'usd') } : undefined} />
        {incomplete > 0 && (
          <Banner
            tone="warning"
            action={
              <Link href="/prices" className="ds-focus rounded text-caption font-semibold">
                قیمت‌ها
              </Link>
            }
          >
            {incomplete.toLocaleString('fa-IR')} دارایی قیمت کامل ندارد.
          </Banner>
        )}
      </section>

      <Section
        title="دارایی‌ها"
        action={
          rows.length > 0 ? (
            <span className="flex gap-2 pe-3 text-caption text-fg-subtle" aria-hidden>
              <span className="w-20 text-end">تومان</span>
              <span className="w-16 text-end">دلار</span>
            </span>
          ) : undefined
        }
      >
        {rows.length === 0 ? (
          <div className="rounded-card bg-panel">
            <EmptyState compact icon={<TrendingUp />} title="در این بازه سود یا زیانی نیست" />
          </div>
        ) : (
          <List>
            {rows.map(({ asset, value }) => (
              <li key={asset.id}>
                <Link href={`/assets/${asset.id}`} className="ds-focus flex min-h-14 items-center gap-2 px-4 py-2 hover:bg-hover active:bg-pressed">
                  <Avatar size="sm" src={asset.icon_url} name={asset.name} fallback={<Coins />} tone="lemon" className="me-1" />
                  <span className="min-w-0 flex-1 truncate text-callout font-medium">{asset.name}</span>
                  <span className="flex w-20 justify-end">
                    <Amount value={value.toman} size="sm" short signed tone="auto" />
                  </span>
                  <span className="flex w-16 justify-end">
                    <Amount value={value.usd} currency="USD" fractionDigits={0} size="sm" signed tone="auto" hideUnit />
                  </span>
                </Link>
              </li>
            ))}
          </List>
        )}
      </Section>

      <NetWorthTrend rows={snapshots} />
    </div>
  );
}
