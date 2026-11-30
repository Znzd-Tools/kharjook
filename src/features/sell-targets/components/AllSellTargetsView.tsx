'use client';

/**
 * All dollar sell targets and stop losses, by asset. Reached ones first.
 * Add new ones on the asset page.
 */
import { useMemo } from 'react';
import Link from 'next/link';
import { Avatar, Badge, Button, EmptyState, Section, Skeleton, Text, TopBar, toast, useConfirm } from '@/design-system';
import { Coins, TrendingUp } from '@/design-system/icons';
import { supabase } from '@/shared/lib/supabase/client';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import { computeAssetPnl } from '@/features/reports/utils/asset-pnl';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { useSellTargets } from '../hooks/use-sell-targets';
import { activeProfitPctUsd, formatCurrent, isReached, type Market } from '../utils/sell-targets';
import { SellTargetCard } from './SellTargetCard';

export function AllSellTargetsView() {
  const goBack = useSafeBack('/assets');
  const confirm = useConfirm();
  const { assets, transactions, dailyPrices } = useData();
  const { usdRate } = useUI();
  const { targets, loaded, reload } = useSellTargets();
  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);

  const groups = useMemo(() => {
    const out: { assetId: string; name: string; icon: string | null; market: Market; reached: number; list: typeof targets }[] = [];
    for (const t of targets) {
      let g = out.find((x) => x.assetId === t.asset_id);
      if (!g) {
        const a = assets.find((x) => x.id === t.asset_id);
        if (!a) continue; // archived
        const pnl = computeAssetPnl(a, transactions, dailyPrices, usdRate, todayStr);
        g = {
          assetId: a.id,
          name: a.name,
          icon: a.icon_url,
          market: { priceUsd: Number(a.price_usd) > 0 ? Number(a.price_usd) : null, profitPctUsd: activeProfitPctUsd(pnl.active) },
          reached: 0,
          list: [],
        };
        out.push(g);
      }
      g.list.push(t);
      if (isReached(t.kind, Number(t.value), g.market)) g.reached++;
    }
    return out.sort((a, b) => b.reached - a.reached || a.name.localeCompare(b.name, 'fa'));
  }, [targets, assets, transactions, dailyPrices, usdRate, todayStr]);

  const remove = async (id: string) => {
    if (!(await confirm({ title: 'این هدف حذف شود؟', confirmLabel: 'حذف', tone: 'danger' }))) return;
    const { error } = await supabase.from('asset_sell_targets').delete().eq('id', id);
    if (error) return toast.error('حذف نشد');
    await reload();
  };

  return (
    <div className="min-h-full bg-canvas pb-10">
      <TopBar onBack={() => goBack()} title="هدف‌های فروش" />
      <div className="space-y-5 px-(--ds-gutter)">
        <Text variant="caption" tone="subtle" className="block">
          همه‌ی هدف‌ها دلاری‌اند. بررسی ساعت ۱۰ و ۲۳ (تهران)؛ هر هدف یک بار خبر می‌دهد. برای هدف جدید، صفحه‌ی دارایی را باز کن.
        </Text>
        {!loaded ? (
          <Skeleton className="h-40 rounded-card" />
        ) : groups.length === 0 ? (
          <div className="rounded-card bg-panel">
            <EmptyState
              icon={<TrendingUp />}
              title="هنوز هدف فروشی نداری"
              description="در صفحه‌ی هر دارایی، بخش «هدف فروش (دلاری)»."
              action={
                <Button render={<Link href="/assets" />} nativeButton={false}>
                  رفتن به دارایی‌ها
                </Button>
              }
            />
          </div>
        ) : (
          groups.map((g) => (
            <Section
              key={g.assetId}
              title={
                <Link href={`/assets/${g.assetId}`} className="ds-focus inline-flex items-center gap-2 rounded">
                  <Avatar size="sm" src={g.icon} name={g.name} fallback={<Coins />} tone="lemon" />
                  {g.name}
                  {g.reached > 0 && <Badge tone="positive">{g.reached.toLocaleString('fa-IR')} رسیده</Badge>}
                </Link>
              }
              description={`قیمت ${formatCurrent('price_above', g.market)} · سود فعال ${formatCurrent('profit_pct', g.market)}`}
            >
              <ul className="space-y-2">
                {g.list.map((t) => (
                  <SellTargetCard key={t.id} target={t} market={g.market} onDelete={() => void remove(t.id)} />
                ))}
              </ul>
            </Section>
          ))
        )}
      </div>
    </div>
  );
}
