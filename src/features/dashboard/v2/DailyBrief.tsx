'use client';

import Link from 'next/link';
import { Amount, Banner, List, ListRow, Section, Skeleton, usePrivacy } from '@/design-system';
import { ArrowDownLeft, ArrowUpLeft, ArrowLeftRight, Coins } from '@/design-system/icons';
import { useLiquiditySettings } from '@/features/liquidity/hooks/use-liquidity-settings';
import { useForecast } from '@/features/liquidity/hooks/use-forecast';
import { daysLeftLabel, type TimelineItem } from '@/features/deadlines/utils/timeline';
import { behavior } from '@/features/reports/utils/behavior';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { useCashflowRows } from '../hooks/use-cashflow-rows';
import { describeTransaction } from '@/features/transactions/utils/describe-transaction';
import { groupConvertTransactions } from '@/features/transactions/utils/convert-transaction';
import { NativeAmount } from '@/features/wallets/components/NativeAmount';
import { dayLabel } from '../utils/hero-trend';

export function DailyBrief({ next }: { next?: TimelineItem }) {
  const { settings, ready } = useLiquiditySettings();
  const { result: r, error, today } = useForecast(settings);
  const { categories } = useData();
  const rows = useCashflowRows();
  const hidden = usePrivacy();
  if (error) return <Banner tone="warning">برای نمایش مانده قابل خرج، اطلاعات را تازه کن.</Banner>;
  if (!r || !ready) return <Skeleton className="h-24 rounded-card" />;
  const month = behavior(rows, categories, today, true);
  const top = month.changes.find((c) => c.pct != null && c.pct !== 0 && c.id);
  return (
    <section aria-label="خلاصه امروز" className="space-y-2 px-1">
      <Link href="/liquidity" className="ds-focus block rounded-control text-body leading-8">
        تا حقوق بعدی در {dayLabel(r.salary)}،{' '}
        <Amount
          value={Math.abs(r.free)}
          size="md"
          compact
          fractionDigits={1}
          tone={r.free < 0 ? 'negative' : 'positive'}
        />
        {r.free < 0 ? ' کسری داری.' : ' قابل خرج داری.'}
        {r.free > 0 && (
          <>
            {' '}
            روزی <Amount value={r.daily} compact size="sm" />.
          </>
        )}
      </Link>
      <div className="space-y-1 text-callout leading-6 text-fg-muted">
        {next && (
          <Link href="/calendar?view=month" className="ds-focus block">
            {next.kind === 'installment' ? 'قسط ' : ''}
            {next.title} {next.daysLeft < 0 ? 'معوق است' : daysLeftLabel(next.daysLeft) + ' سررسید می‌شود'}.
          </Link>
        )}
        {top && !month.missing && !hidden && (
          <Link className="ds-focus block" href="/reports/weekly">
            هزینه «{top.name}» نسبت به همین بازه در ماه قبل {Math.abs(top.pct!).toLocaleString('fa-IR')}٪{' '}
            {top.delta > 0 ? 'بیشتر' : 'کمتر'} شده.
          </Link>
        )}
      </div>
      <div className="flex flex-wrap gap-x-5 text-caption font-semibold text-accent">
        <Link className="ds-focus py-1" href="/liquidity">
          محاسبه نقدینگی
        </Link>
        <Link className="ds-focus py-1" href="/reports/weekly">
          رفتار هفتگی
        </Link>
        <Link className="ds-focus py-1" href="/reports/growth">
          بازده واقعی
        </Link>
      </div>
    </section>
  );
}

export function PrimaryActions() {
  return (
    <nav aria-label="ثبت تراکنش" className="grid grid-cols-4 rounded-card bg-panel py-2">
      {(
        [
          ['EXPENSE', 'هزینه', ArrowUpLeft],
          ['INCOME', 'درآمد', ArrowDownLeft],
          ['TRANSFER', 'انتقال', ArrowLeftRight],
          ['BUY', 'خرید', Coins],
        ] as const
      ).map(([key, title, Icon]) => (
        <Link
          key={key}
          href={'/transactions/new?type=' + key}
          className="ds-focus flex flex-col items-center gap-1 rounded-control py-2 text-caption font-medium hover:bg-hover"
        >
          <Icon
            className={
              'size-5 ' +
              (key === 'EXPENSE' ? 'text-negative-ink' : key === 'INCOME' ? 'text-positive-ink' : 'text-accent')
            }
          />
          {title}
        </Link>
      ))}
    </nav>
  );
}

export function RecentEntries() {
  const { assets, archivedAssets, persons, categories, wallets, archivedWallets } = useData();
  const transactions = useCashflowRows();
  const lookup = {
    assets: [...assets, ...archivedAssets],
    wallets: [...wallets, ...archivedWallets],
    persons,
    categories,
  };
  const pairs = groupConvertTransactions(transactions);
  const buys = new Set(pairs.map((p) => p.buy.id));
  const sells = new Set(pairs.map((p) => p.sell.id));
  const recent = [...transactions]
    .sort((a, b) => b.date_string.localeCompare(a.date_string) || b.created_at.localeCompare(a.created_at))
    .filter((t) => !buys.has(t.id))
    .slice(0, 5);
  if (!recent.length) return null;
  return (
    <Section
      title="تراکنش‌های اخیر"
      action={
        <Link className="ds-focus text-caption text-accent" href="/transactions">
          همه تراکنش‌ها
        </Link>
      }
    >
      <List>
        {recent.map((tx) => {
          const v = describeTransaction(tx, lookup);
          const currency = lookup.wallets.find((w) => w.id === (tx.source_wallet_id ?? tx.target_wallet_id))?.currency;
          const value = tx.amount_toman_at_time;
          const native = tx.source_wallet_id ? tx.source_amount : tx.target_amount;
          return (
            <ListRow
              key={tx.id}
              render={<Link href={'/transactions/' + tx.id + '/edit'} />}
              title={sells.has(tx.id) ? 'تبدیل دارایی' : v.title}
              subtitle={dayLabel(tx.date_string)}
              trailing={
                value != null ? (
                  <Amount
                    value={Math.abs(value) * (v.direction || 1)}
                    tone={v.direction ? 'auto' : 'default'}
                    size="sm"
                    compact
                  />
                ) : currency && native ? (
                  <NativeAmount value={native} currency={currency} compact size="sm" />
                ) : null
              }
            />
          );
        })}
      </List>
    </Section>
  );
}
