'use client';

/**
 * Home answers two questions: what is my portfolio worth, and which payment
 * is near. Then the user's shortcuts, the goals and the last transactions.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Amount, AreaChart, Button, Card, IconButton, List, ListRow, Section, Skeleton, setPrivacy, toast, usePrivacy } from '@/design-system';
import { AlertTriangle, ChevronLeft, Eye, EyeOff, RefreshCw } from '@/design-system/icons';
import { usePayments } from '@/features/deadlines/hooks/use-payments';
import { PaymentRows } from '@/features/deadlines/v2/PaymentRows';
import { useAssetPlaces } from '@/features/asset-places/hooks/use-asset-places';
import { GoalRows } from '@/features/goals/components/GoalRows';
import { useGoalRows } from '@/features/goals/hooks/use-goal-rows';
import { useMoneyPlanData } from '@/features/money-plan/hooks/use-money-plan-data';
import { summarizeDebts } from '@/features/money-plan/utils/debts';
import { useSnapshots } from '@/features/portfolio-history/components/NetWorthTrend';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { TransactionAvatar } from '@/features/transactions/v2/TransactionAvatar';
import { groupConvertTransactions } from '@/features/transactions/utils/convert-transaction';
import { describeTransaction } from '@/features/transactions/utils/describe-transaction';
import { NativeAmount } from '@/features/wallets/components/NativeAmount';
import { addDays, formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { sortTransactionsNewestFirst } from '@/shared/utils/sort-transactions';
import { usePortfolioValue } from '../hooks/use-portfolio-value';
import { dayLabel, heroTrend } from '../utils/hero-trend';
import { stalePriceAssets } from '../utils/insights';
import { ShortcutsBlock } from './ShortcutsBlock';
import { useShortcuts } from './use-shortcuts';

export function HomeV2() {
  const { isDataSettled, dataFetchError, wallets, assets, transactions } = useData();
  const payments = usePayments();

  if (isDataSettled && !dataFetchError && !wallets.length && !assets.length && !transactions.length && !payments.items.length) {
    return (
      <div className="space-y-5 px-(--ds-gutter) py-6">
        <h1 className="text-headline font-extrabold">از کجا شروع کنیم؟</h1>
        <p className="text-callout text-fg-muted">اول یک کیف پول بساز و موجودی‌اش را وارد کن.</p>
        <Button fullWidth nativeButton={false} render={<Link href="/manage/wallets" />}>
          ساخت اولین کیف پول
        </Button>
        <Button fullWidth variant="secondary" nativeButton={false} render={<Link href="/manage/assets" />}>
          افزودن دارایی
        </Button>
      </div>
    );
  }

  const near = payments.days.flatMap((d) => d.entries).slice(0, 3);

  return (
    <div className="space-y-6 px-(--ds-gutter) pt-1 pb-8">
      <div className="space-y-2">
        <PortfolioHero />
        <PriceAlert />
      </div>
      {near.length > 0 && (
        <Section title="پرداخت نزدیک" action={<AllLink href="/deadlines" label="همه پرداخت‌ها" />}>
          <PaymentRows entries={near} payments={payments} showDue />
        </Section>
      )}
      <Shortcuts overdue={payments.items.filter((i) => i.daysLeft < 0).length} />
      <Goals />
      <LastTransactions />
    </div>
  );
}

function Shortcuts({ overdue }: { overdue: number }) {
  const { keys, save } = useShortcuts();
  const { placements } = useAssetPlaces();
  if (!keys) return <Skeleton className="h-48 rounded-card" />;
  const unplaced = [...placements.values()].filter((p) => p.unplaced > 0 || p.over > 0).length;
  return <ShortcutsBlock keys={keys} onChange={(next) => void save(next)} badges={{ places: unplaced, deadlines: overdue }} />;
}

/** The three goals farthest from their target. */
function Goals() {
  const rows = useGoalRows();
  if (rows.length === 0) return null;
  return (
    <Section title="هدف‌ها" action={<AllLink href="/manage/goals" label="همه هدف‌ها" />}>
      <GoalRows rows={rows.slice(0, 3)} />
    </Section>
  );
}

function AllLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} aria-label={label} className="ds-focus rounded text-caption text-accent-ink">
      همه
    </Link>
  );
}

function PortfolioHero() {
  const { refreshAll } = useData();
  const { usdRate, usdRateIsSet } = useUI();
  const { totalToman } = usePortfolioValue();
  const { debts, isLoading: debtsLoading } = useMoneyPlanData();
  const snapshots = useSnapshots();
  const hidden = usePrivacy();
  const [refreshing, setRefreshing] = useState(false);
  const debtToman = useMemo(() => summarizeDebts(debts).totalToman, [debts]);

  const trend = useMemo(() => {
    if (!snapshots) return [];
    const today = todayJalaali();
    const live = { date: formatJalaali(today), toman: totalToman, usd: 0 };
    return heroTrend(snapshots, '1m', 'TOMAN', live, formatJalaali(addDays(today, -31)));
  }, [snapshots, totalToman]);

  return (
    <Card variant="hero" padding="md" className="space-y-2">
      <section aria-label="ارزش سبد" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-caption text-fg-on-hero-muted">سبد</p>
          <div className="-me-2 flex items-center">
            <IconButton
              size="sm"
              aria-label="به‌روزرسانی قیمت‌ها"
              icon={<RefreshCw className={refreshing ? 'animate-spin' : undefined} />}
              disabled={refreshing}
              className="text-fg-on-hero hover:bg-white/30"
              onClick={async () => {
                setRefreshing(true);
                const complete = await refreshAll();
                setRefreshing(false);
                if (complete) toast.success('قیمت‌ها به‌روز شد');
                else toast.warning('بعضی قیمت‌ها نرسید');
              }}
            />
            <IconButton
              size="sm"
              aria-label={hidden ? 'نمایش مبالغ' : 'پنهان کردن مبالغ'}
              icon={hidden ? <EyeOff /> : <Eye />}
              className="text-fg-on-hero hover:bg-white/30"
              onClick={() => setPrivacy(!hidden)}
            />
          </div>
        </div>
        <Amount value={totalToman} size="hero" compact tone="inherit" />
        <div className="flex min-h-5 items-center justify-between gap-3 text-caption text-fg-on-hero-muted">
          {usdRateIsSet ? (
            <span className="inline-flex items-baseline gap-1">
              <Amount value={totalToman / usdRate} currency="USD" fractionDigits={0} hideUnit size="xs" tone="inherit" /> دلار
            </span>
          ) : (
            <Link href="/prices?edit=1" className="ds-focus rounded underline">
              نرخ دلار را وارد کن
            </Link>
          )}
          {!debtsLoading && debtToman > 0 && (
            <Link href="/debts" className="ds-focus inline-flex items-baseline gap-1 rounded">
              بدهی <Amount value={debtToman} short size="xs" tone="inherit" />
            </Link>
          )}
        </div>
        {trend.length > 2 && (
          <AreaChart
            data={trend}
            tone="on-hero"
            height={52}
            aria-label="ارزش سبد در یک ماه گذشته"
            formatValue={(v) => <Amount value={v} size="xs" compact />}
          />
        )}
      </section>
    </Card>
  );
}

/** One line when the portfolio number may be wrong because of a price. */
function PriceAlert() {
  const { assets, transactions, dailyPrices, isDataSettled } = useData();
  const { usdRate } = useUI();
  const { missingRates } = usePortfolioValue();
  const stale = useMemo(
    () => stalePriceAssets(assets, transactions, dailyPrices, usdRate, todayJalaali()),
    [assets, transactions, dailyPrices, usdRate]
  );
  if (!isDataSettled) return null;
  const names = stale.slice(0, 2).map((a) => a.name).join('، ');
  const text =
    missingRates.length > 0
      ? `نرخ ${missingRates.join('، ')} ثبت نشده`
      : stale.length > 0
        ? `قیمت ${names}${stale.length > 2 ? ` و ${(stale.length - 2).toLocaleString('fa-IR')} دارایی دیگر` : ''} قدیمی است`
        : null;
  if (!text) return null;
  return (
    <Link href="/prices" className="ds-focus flex min-h-10 items-center gap-2 rounded-control bg-warning-soft px-3 text-caption text-warning-ink">
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <ChevronLeft className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

function LastTransactions() {
  const { assets, archivedAssets, persons, categories, wallets, archivedWallets, transactions } = useData();
  const lookup = useMemo(
    () => ({ assets: [...assets, ...archivedAssets], wallets: [...wallets, ...archivedWallets], persons, categories }),
    [assets, archivedAssets, wallets, archivedWallets, persons, categories]
  );
  const { recent, converts } = useMemo(() => {
    const pairs = groupConvertTransactions(transactions);
    const buys = new Set(pairs.map((p) => p.buy.id));
    return {
      converts: new Set(pairs.map((p) => p.sell.id)),
      recent: sortTransactionsNewestFirst(transactions.filter((t) => !buys.has(t.id))).slice(0, 3),
    };
  }, [transactions]);
  if (recent.length === 0) return null;
  const today = todayJalaali();
  const day = (d: string) => (d === formatJalaali(today) ? 'امروز' : d === formatJalaali(addDays(today, -1)) ? 'دیروز' : dayLabel(d));

  return (
    <Section title="آخرین تراکنش‌ها" action={<AllLink href="/transactions" label="همه تراکنش‌ها" />}>
      <List>
        {recent.map((tx) => {
          const v = describeTransaction(tx, lookup);
          const convert = converts.has(tx.id);
          const wallet = lookup.wallets.find((w) => w.id === (tx.source_wallet_id ?? tx.target_wallet_id));
          const foreign = wallet && wallet.currency !== 'IRT' && wallet.currency !== 'USD' ? wallet.currency : null;
          return (
            <ListRow
              key={tx.id}
              chevron={false}
              render={<Link href={`/transactions/${tx.id}/edit`} />}
              leading={<TransactionAvatar tx={tx} categoryName={v.categoryName} convert={convert} />}
              title={convert ? 'تبدیل دارایی' : v.title}
              subtitle={[day(tx.date_string), wallet?.name].filter(Boolean).join(' · ')}
              trailing={
                foreign && typeof v.unit !== 'object' ? (
                  <NativeAmount value={v.amount} currency={foreign} compact size="sm" />
                ) : typeof v.unit === 'object' ? (
                  <span className="tabular">
                    {v.amount.toLocaleString('fa-IR', { maximumFractionDigits: 6 })} {v.unit.asset}
                  </span>
                ) : (
                  <Amount
                    value={v.direction === -1 ? -v.amount : v.amount}
                    currency={v.unit}
                    size="sm"
                    short
                    signed={v.direction === 1}
                    tone={v.direction === 1 ? 'positive' : 'default'}
                  />
                )
              }
            />
          );
        })}
      </List>
    </Section>
  );
}
