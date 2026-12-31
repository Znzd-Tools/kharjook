'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Amount,
  AreaChart,
  Avatar,
  Banner,
  Button,
  EmptyState,
  IconButton,
  List,
  ListRow,
  Menu,
  Section,
  SegmentedControl,
  Sheet,
  TopBar,
} from '@/design-system';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpLeft, Coins, MoreHorizontal, Pencil, Plus, Target, TrendingUp } from '@/design-system/icons';
import { AssetPlacesSection } from '@/features/asset-places/components/AssetPlacesSection';
import { usePortfolioValue } from '@/features/dashboard/hooks/use-portfolio-value';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { GoalRows } from '@/features/goals/components/GoalRows';
import { useGoalRows } from '@/features/goals/hooks/use-goal-rows';
import { AssetPnlTable } from '@/features/pnl/components/AssetPnlTable';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { computeAssetPnl } from '@/features/reports/utils/asset-pnl';
import { CONVERT_UI_MODE } from '@/features/transactions/utils/convert-transaction';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import type { Asset, Transaction } from '@/shared/types/domain';
import { calculateAssetStats } from '@/shared/utils/calculate-asset-stats';
import { assetDecimals, formatAssetAmount } from '@/shared/utils/format-asset-amount';
import { toPersianDigits } from '@/shared/utils/format-display-number';
import { addDays, formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { sortTransactionsNewestFirst } from '@/shared/utils/sort-transactions';
import { AssetTrades } from './AssetTrades';

export interface AssetDetailsViewProps {
  assetId: string;
}

/** One asset: value, profit in every range, goal, where it is kept, the last trades. */
export function AssetDetailsView({ assetId }: AssetDetailsViewProps) {
  const router = useRouter();
  const goBack = useSafeBack('/assets');
  const { assets, transactions, dailyPrices } = useData();
  const { usdRate } = useUI();
  const { totalToman } = usePortfolioValue();
  const [showTrades, setShowTrades] = useState(false);
  const [showTrend, setShowTrend] = useState(false);
  const goalRows = useGoalRows(assetId);
  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);

  const asset = assets.find((a) => a.id === assetId);
  const data = useMemo(() => {
    if (!asset) return null;
    return {
      stats: calculateAssetStats(asset, transactions, 'TOMAN', usdRate),
      pnl: computeAssetPnl(asset, transactions, dailyPrices, usdRate, todayStr),
      trades: sortTransactionsNewestFirst(
        transactions.filter((t) => t.asset_id === asset.id || t.source_asset_id === asset.id || t.target_asset_id === asset.id)
      ),
    };
  }, [asset, transactions, dailyPrices, usdRate, todayStr]);

  if (!asset || !data) {
    return (
      <div className="min-h-full bg-canvas">
        <TopBar onBack={goBack} title="دارایی" />
        <EmptyState title="دارایی پیدا نشد" />
      </div>
    );
  }

  if (showTrades) {
    return (
      <div className="min-h-full bg-canvas">
        <TopBar onBack={() => setShowTrades(false)} title={`معامله‌های ${asset.name}`} />
        <AssetTrades asset={asset} />
      </div>
    );
  }

  const { stats, pnl, trades } = data;
  const decimals = assetDecimals(asset);
  const holding = pnl.holdings > 0;
  const share = asset.include_in_balance !== false && totalToman > 0 ? (stats.currentValueToman / totalToman) * 100 : null;
  const excluded = [asset.include_in_balance === false ? 'ارزش سبد' : null, asset.include_in_profit_loss === false ? 'سود و زیان' : null].filter(Boolean);

  return (
    <div className="min-h-full bg-canvas pb-32">
      <TopBar
        onBack={goBack}
        title={asset.name}
        actions={
          <Menu
            trigger={<IconButton aria-label="گزینه‌های بیشتر" icon={<MoreHorizontal />} />}
            items={[
              { key: 'trend', label: 'روند قیمت', icon: <TrendingUp />, onSelect: () => setShowTrend(true) },
              { key: 'goal', label: 'هدف', icon: <Target />, onSelect: () => router.push('/manage/goals') },
              { key: 'edit', label: 'ویرایش دارایی', icon: <Pencil />, onSelect: () => router.push('/manage/assets') },
            ]}
          />
        }
      />

      <div className="space-y-5 px-(--ds-gutter)">
        <section aria-label="ارزش فعلی" className="flex items-center gap-4 px-1">
          <Avatar size="xl" src={asset.icon_url} name={asset.name} fallback={<Coins />} tone="lemon" />
          <div className="min-w-0 space-y-1">
            <Amount value={stats.currentValueToman} size="hero" compact />
            <p className="flex flex-wrap items-baseline gap-x-1 text-caption text-fg-subtle">
              <Amount value={stats.currentValueUsd} currency="USD" fractionDigits={0} hideUnit size="xs" tone="muted" /> دلار ·{' '}
              <span className="tabular">
                {formatAssetAmount(stats.totalAmount, decimals)} {asset.unit}
              </span>
            </p>
          </div>
        </section>

        {pnl.included && <AssetPnlTable pnl={pnl} firstDate={trades.at(-1)?.date_string ?? null} today={todayStr} />}

        {stats.currentPriceSource === 'trade' && (
          <Banner
            tone="warning"
            action={
              <Link href="/prices" className="ds-focus rounded text-caption font-semibold">
                ثبت قیمت
              </Link>
            }
          >
            قیمت روز ندارد{stats.currentPriceDate ? `؛ قیمت معاملهٔ ${toPersianDigits(stats.currentPriceDate)} حساب شد` : ''}.
          </Banner>
        )}
        {excluded.length > 0 && <Banner tone="info">در {excluded.join(' و ')} حساب نمی‌شود.</Banner>}

        {holding && (
          <List aria-label="خلاصه">
            <PriceRow label="میانگین خرید" toman={stats.avgBuyPriceToman} usd={stats.avgBuyPriceUsd} />
            <PriceRow label="قیمت امروز" toman={stats.currentPriceToman} usd={stats.currentPriceUsd} />
            {share != null && (
              <ListRow size="sm" title="سهم از سبد" trailing={<span className="font-medium tabular">{share.toLocaleString('fa-IR', { maximumFractionDigits: share < 10 ? 1 : 0 })}٪</span>} />
            )}
          </List>
        )}

        {goalRows.length > 0 && (
          <Section title="هدف">
            <GoalRows rows={goalRows} showAction />
          </Section>
        )}

        <AssetPlacesSection asset={asset} />

        <Section
          title="معامله‌ها"
          action={
            trades.length > 0 ? (
              <Button variant="link" size="sm" aria-label="همه معامله‌ها" onClick={() => setShowTrades(true)}>
                همه
              </Button>
            ) : undefined
          }
        >
          {trades.length === 0 ? (
            <div className="rounded-card bg-panel">
              <EmptyState compact icon={<ArrowLeftRight />} title="معامله‌ای نیست" />
            </div>
          ) : (
            <List>
              {trades.slice(0, 3).map((tx) => (
                <TradeRow key={tx.id} tx={tx} asset={asset} decimals={decimals} />
              ))}
            </List>
          )}
        </Section>
      </div>

      <Sheet open={showTrend} onOpenChange={setShowTrend} title={`روند قیمت ${asset.name}`}>
        <TrendPanel asset={asset} />
      </Sheet>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-(--ds-max-width) gap-2 bg-canvas/90 px-(--ds-gutter) pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] backdrop-blur-md">
        <Button
          variant="soft"
          size="lg"
          startIcon={<ArrowLeftRight />}
          onClick={() => router.push(`/transactions/new?${new URLSearchParams({ type: CONVERT_UI_MODE, assetId: asset.id })}`)}
        >
          تبدیل
        </Button>
        <Button size="lg" className="min-w-0 flex-1" startIcon={<Plus />} onClick={() => router.push(`/transactions/new?assetId=${asset.id}`)}>
          ثبت معامله
        </Button>
      </div>
    </div>
  );
}

function PriceRow({ label, toman, usd }: { label: string; toman: number; usd: number }) {
  return (
    <ListRow
      size="sm"
      title={label}
      trailing={<Amount value={toman} size="sm" short />}
      trailingSubtitle={usd > 0 ? <Amount value={usd} currency="USD" size="xs" fractionDigits={usd < 1 ? 4 : usd < 1000 ? 2 : 0} tone="muted" /> : undefined}
    />
  );
}

const TYPE_LABEL: Record<Transaction['type'], string> = { BUY: 'خرید', SELL: 'فروش', TRANSFER: 'انتقال', INCOME: 'درآمد', EXPENSE: 'هزینه' };

function TradeRow({ tx, asset, decimals }: { tx: Transaction; asset: Asset; decimals: number }) {
  const into = tx.type === 'BUY' || tx.type === 'INCOME' || (tx.type === 'TRANSFER' && tx.target_asset_id === asset.id);
  const qty = Number(tx.amount ?? (into ? tx.target_amount : tx.source_amount)) || 0;
  const toman = Number(tx.amount_toman_at_time) || qty * (Number(tx.price_toman) || 0);
  return (
    <ListRow
      chevron={false}
      render={<Link href={`/transactions/${tx.id}/edit`} />}
      leading={<Avatar tone={into ? 'positive' : 'negative'} fallback={into ? <ArrowDownLeft /> : <ArrowUpLeft />} />}
      title={TYPE_LABEL[tx.type]}
      subtitle={`${dayLabel(tx.date_string)} · ${formatAssetAmount(qty, decimals)} ${asset.unit}`}
      trailing={toman > 0 ? <Amount value={toman} size="sm" short /> : undefined}
    />
  );
}

function TrendPanel({ asset }: { asset: Asset }) {
  const { dailyPrices } = useData();
  const [unit, setUnit] = useState<'USD' | 'TOMAN'>('USD');
  const points = useMemo(() => {
    const from = formatJalaali(addDays(todayJalaali(), -365));
    const rows = dailyPrices
      .filter((p) => p.asset_id === asset.id && p.date_string >= from)
      .sort((a, b) => a.date_string.localeCompare(b.date_string))
      .map((p) => ({ key: p.date_string, label: dayLabel(p.date_string), value: Number(unit === 'USD' ? p.price_usd : p.price_toman) }))
      .filter((p) => p.value > 0);
    const step = Math.max(1, Math.ceil(rows.length / 90));
    return rows.filter((_, i) => (rows.length - 1 - i) % step === 0);
  }, [dailyPrices, asset.id, unit]);
  const digits = (points.at(-1)?.value ?? 0) < 1 ? 4 : 2;

  return (
    <div className="space-y-4">
      <SegmentedControl
        aria-label="واحد قیمت"
        size="sm"
        value={unit}
        onValueChange={setUnit}
        options={[
          { value: 'USD', label: 'دلار' },
          { value: 'TOMAN', label: 'تومان' },
        ]}
      />
      {points.length < 2 ? (
        <EmptyState compact icon={<TrendingUp />} title="هنوز قیمت کافی ثبت نشده" />
      ) : (
        <>
          <AreaChart
            data={points}
            height={160}
            aria-label={`قیمت ${asset.name} در یک سال`}
            formatValue={(v) => <Amount value={v} currency={unit} size="xs" compact={unit === 'TOMAN'} fractionDigits={unit === 'USD' ? digits : undefined} />}
          />
          <div className="flex justify-between text-micro text-fg-subtle" dir="ltr">
            <span>{points[0]!.label}</span>
            <span>{points.at(-1)!.label}</span>
          </div>
        </>
      )}
    </div>
  );
}
