'use client';

import { UnplacedAssetsCard } from '@/features/asset-places/components/UnplacedAssetsCard';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Amount,
  Avatar,
  Badge,
  Button,
  Chip,
  ChipGroup,
  Delta,
  EmptyState,
  List,
  ListRow,
  Section,
  SegmentedControl,
  Skeleton,
} from '@/design-system';
import { Coins } from '@/design-system/icons';
import type { Asset } from '@/shared/types/domain';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { calculateAssetStats } from '@/shared/utils/calculate-asset-stats';
import { assetDecimals, formatAssetAmount } from '@/shared/utils/format-asset-amount';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import type { PnlView } from '@/features/pnl/utils/pnl-summary';
import {
  computeAssetPnl,
  pnlPercent,
  type AssetPnl,
} from '@/features/reports/utils/asset-pnl';
import {
  filterAssetsForList,
  groupAssetsByCategory,
  type AssetListViewMode,
  type ZeroValueFilter,
} from '@/features/assets/utils/asset-list-filters';

export function AssetsTab() {
  const router = useRouter();
  const { assets, categories, transactions, dailyPrices, isLoadingData } = useData();
  const { currencyMode, usdRate } = useUI();
  const [viewMode, setViewMode] = useState<AssetListViewMode>('groups');
  const [zeroValueFilter, setZeroValueFilter] = useState<ZeroValueFilter>('hide');
  const [pnlView, setPnlView] = useState<PnlView>('active');
  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);

  // Active / this-year / from-the-beginning P/L per asset (one shared engine).
  const pnlByAssetId = useMemo(() => {
    const map = new Map<string, AssetPnl>();
    for (const asset of assets) {
      map.set(asset.id, computeAssetPnl(asset, transactions, dailyPrices, usdRate, todayStr));
    }
    return map;
  }, [assets, transactions, dailyPrices, usdRate, todayStr]);

  const visibleAssets = useMemo(
    () => filterAssetsForList(assets, transactions, currencyMode, usdRate, zeroValueFilter),
    [assets, transactions, currencyMode, usdRate, zeroValueFilter]
  );

  const groupedAssets = useMemo(
    () => groupAssetsByCategory(visibleAssets, categories),
    [visibleAssets, categories]
  );

  const flatAssets = useMemo(() => {
    return [...visibleAssets].sort((a, b) => {
      const orderA = Number.isFinite(a.order_index) ? Number(a.order_index) : 0;
      const orderB = Number.isFinite(b.order_index) ? Number(b.order_index) : 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name, 'fa');
    });
  }, [visibleAssets]);

  const openAsset = (id: string) => router.push(`/assets/${id}`);

  const rowProps = { transactions, currencyMode, usdRate, pnlView, onOpen: openAsset };

  return (
    <div className="space-y-5 px-(--ds-gutter) pt-1 pb-6">
      <div className="space-y-3">
        {isLoadingData && assets.length === 0 && (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-card" />
            ))}
          </div>
        )}

        {!isLoadingData && assets.length === 0 && (
          <div className="rounded-card bg-panel">
            <EmptyState
              icon={<Coins />}
              title="هنوز دارایی‌ای نساخته‌ای"
              action={<Button onClick={() => router.push('/manage/assets')}>افزودن دارایی</Button>}
            />
          </div>
        )}

        {assets.length > 0 && (
          <div className="flex items-center gap-2">
            <ChipGroup aria-label="نمایش" value={[viewMode]} onValueChange={(v) => v[0] && setViewMode(v[0] as AssetListViewMode)} scroll={false}>
              <Chip value="groups">گروه‌ها</Chip>
              <Chip value="all">همه</Chip>
            </ChipGroup>
            <span className="h-5 w-px bg-line" aria-hidden />
            <ChipGroup aria-label="دارایی‌های صفر" value={[zeroValueFilter]} onValueChange={(v) => v[0] && setZeroValueFilter(v[0] as ZeroValueFilter)} scroll={false}>
              <Chip value="hide">بدون صفر</Chip>
              <Chip value="show">شامل صفر</Chip>
            </ChipGroup>
          </div>
        )}

        {visibleAssets.length > 0 && (
          <SegmentedControl
            aria-label="بازه سود"
            size="sm"
            value={pnlView}
            onValueChange={setPnlView}
            options={[
              { value: 'active', label: 'سود فعال' },
              { value: 'year', label: 'سود امسال' },
              { value: 'allTime', label: 'سود از ابتدا' },
            ]}
          />
        )}

        {assets.length > 0 && visibleAssets.length === 0 && (
          <div className="rounded-card bg-panel">
            <EmptyState
              icon={<Coins />}
              title="دارایی با ارزش غیرصفر نیست"
              action={<Button variant="soft" onClick={() => setZeroValueFilter('show')}>نمایش دارایی‌های صفر</Button>}
            />
          </div>
        )}
      </div>

      {visibleAssets.length > 0 &&
        (viewMode === 'groups' ? (
          groupedAssets.map((group) => (
            <Section
              key={group.id}
              title={
                <span className="inline-flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{ backgroundColor: group.color }} aria-hidden />
                  {group.name}
                </span>
              }
            >
              <List>
                {group.assets.map((asset) => (
                  <AssetListRow
                    key={asset.id}
                    asset={asset}
                    groupColor={group.color}
                    pnl={pnlByAssetId.get(asset.id)}
                    {...rowProps}
                  />
                ))}
              </List>
            </Section>
          ))
        ) : (
          <List>
            {flatAssets.map((asset) => (
              <AssetListRow
                key={asset.id}
                asset={asset}
                groupColor={categories.find((c) => c.id === asset.category_id)?.color}
                pnl={pnlByAssetId.get(asset.id)}
                {...rowProps}
              />
            ))}
          </List>
        ))}

      <UnplacedAssetsCard />
    </div>
  );
}

function AssetListRow({
  asset,
  groupColor,
  transactions,
  currencyMode,
  usdRate,
  pnl,
  pnlView,
  onOpen,
}: {
  asset: Asset;
  groupColor?: string;
  transactions: Parameters<typeof calculateAssetStats>[1];
  currencyMode: Parameters<typeof calculateAssetStats>[2];
  usdRate: number;
  pnl: AssetPnl | undefined;
  pnlView: PnlView;
  onOpen: (id: string) => void;
}) {
  const stats = calculateAssetStats(asset, transactions, currencyMode, usdRate);
  const displayValue = currencyMode === 'USD' ? stats.currentValueUsd : stats.currentValueToman;
  const decimals = assetDecimals(asset);
  // No price: the open part is unknown, so no range has a true number.
  const range =
    !pnl?.included || !pnl.active.available
      ? null
      : pnlView === 'active'
        ? pnl.holdings > 0
          ? { value: pnl.active.value, base: pnl.active.cost }
          : null
        : pnlView === 'year'
          ? { value: pnl.year.value, base: pnl.year.base }
          : { value: pnl.allTime.value, base: pnl.allTime.invested };

  return (
    <ListRow
      onClick={() => onOpen(asset.id)}
      chevron={false}
      leading={<Avatar src={asset.icon_url} name={asset.name} fallback={<Coins />} color={groupColor} />}
      title={asset.name}
      subtitle={
        <span className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1">
            <span className="tabular">
              {formatAssetAmount(stats.totalAmount, decimals)} {asset.unit}
            </span>
            {asset.include_in_balance === false && <Badge tone="info">خارج از ارزش کل</Badge>}
            {asset.include_in_profit_loss === false && <Badge tone="warning">خارج از سود و زیان</Badge>}
            {stats.totalAmount > 0 && stats.currentPriceSource === 'trade' && <Badge>قیمت آخرین معامله</Badge>}
          </span>
        </span>
      }
      trailing={
        <span className="flex flex-col items-end gap-1">
          <Amount value={displayValue} currency={currencyMode} size="sm" compact />
          {range && (
            <span className="flex items-center gap-2 text-micro text-fg-subtle">
              {(['TOMAN', 'USD'] as const).map((unit) => {
                const pct = pnlPercent(range.value, range.base, unit);
                return pct === null ? null : (
                  <span key={unit} className="inline-flex items-center gap-0.5" aria-label={`سود ${unit === 'USD' ? 'دلاری' : 'تومانی'}`}>
                    {unit === 'USD' ? '$' : 'ت'} <Delta value={pct} />
                  </span>
                );
              })}
            </span>
          )}
        </span>
      }
    />
  );
}
