'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Amount,
  Avatar,
  Chip,
  ChipGroup,
  Disclosure,
  EmptyState,
  IconButton,
  List,
  ListRow,
  Text,
  toast,
  useConfirm,
} from '@/design-system';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpLeft, Pencil, Trash2 } from '@/design-system/icons';
import { PositionHistory } from '@/features/pnl/components/PositionHistory';
import { positionHistory } from '@/features/pnl/utils/position-history';
import { supabase } from '@/shared/lib/supabase/client';
import type { Asset } from '@/shared/types/domain';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { assetTradeHistory } from '../utils/trade-performance';
import { TradeReturn } from './TradeReturn';
import { toPersianDigits } from '@/shared/utils/format-display-number';
import { assetDecimals, formatAssetAmount } from '@/shared/utils/format-asset-amount';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import { sortTransactionsNewestFirst } from '@/shared/utils/sort-transactions';
import {
  TransactionHistoryTypeFilter,
  type TxHistoryTypeFilter,
} from '@/features/transactions/components/TransactionHistoryTypeFilter';
import { TransactionHistorySearchBar } from '@/features/transactions/components/TransactionHistorySearchBar';
import {
  convertGroupMatchesSearch,
  transactionMatchesSearch,
} from '@/features/transactions/utils/transaction-history-search';
import {
  ConvertTransactionCard,
  convertGroupsForAsset,
} from '@/features/transactions/components/ConvertTransactionCard';
import {
  groupConvertTransactions,
  transactionIdsInConvertGroups,
  type ConvertTransactionGroup,
} from '@/features/transactions/utils/convert-transaction';

const TYPE_LABELS: Record<string, string> = {
  BUY: 'خرید',
  SELL: 'فروش',
  TRANSFER: 'انتقال',
  INCOME: 'درآمد',
  EXPENSE: 'هزینه',
};

/** Every trade of one asset: search, filters, per-trade return, holding periods. */
export function AssetTrades({ asset }: { asset: Asset }) {
  const router = useRouter();
  const confirm = useConfirm();
  const assetId = asset.id;
  const { assets, categories, transactions, setTransactions, wallets } = useData();
  const { currencyMode, usdRate } = useUI();
  const [txTypeFilter, setTxTypeFilter] = useState<TxHistoryTypeFilter>('ALL');
  const [txSearchQuery, setTxSearchQuery] = useState('');
  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);
  const decimals = assetDecimals(asset);

  const [returnFilter, setReturnFilter] = useState('all');
  const [returnOrder, setReturnOrder] = useState('date');
  const tradeView = txTypeFilter === 'BUY' || txTypeFilter === 'SELL';
  const history = useMemo(
    () => assetTradeHistory(asset, transactions, currencyMode, usdRate, todayStr),
    [asset, transactions, currencyMode, usdRate, todayStr]
  );

  const assetTxsSorted = useMemo(() => {
    const touching = transactions.filter(
      (tx) =>
        tx.asset_id === assetId ||
        tx.source_asset_id === assetId ||
        tx.target_asset_id === assetId
    );
    return sortTransactionsNewestFirst(touching);
  }, [transactions, assetId]);

  const visibleAssetTxs = useMemo(() => {
    if (txTypeFilter === 'ALL') return assetTxsSorted;
    return assetTxsSorted.filter((tx) => tx.type === txTypeFilter);
  }, [assetTxsSorted, txTypeFilter]);

  const convertGroups = useMemo(
    () => convertGroupsForAsset(assetId, groupConvertTransactions(transactions)),
    [assetId, transactions]
  );
  const convertTxIds = useMemo(
    () => transactionIdsInConvertGroups(transactions),
    [transactions]
  );
  const historyLookup = useMemo(
    () => ({ wallets, assets, categories }),
    [wallets, assets, categories]
  );

  const assetHistoryItems = useMemo(() => {
    type HistoryItem =
      | { kind: 'convert'; date: string; group: ConvertTransactionGroup }
      | { kind: 'tx'; date: string; tx: (typeof assetTxsSorted)[number] };
    const items: HistoryItem[] = [];
    for (const group of convertGroups) {
      if (txTypeFilter !== 'ALL') {
        const matches =
          (txTypeFilter === 'SELL' && group.sell.source_asset_id === assetId) ||
          (txTypeFilter === 'BUY' && group.buy.target_asset_id === assetId);
        if (!matches) continue;
      }
      if (!convertGroupMatchesSearch(group, txSearchQuery, historyLookup)) continue;
      items.push({ kind: 'convert', date: group.sell.date_string, group });
    }
    for (const tx of visibleAssetTxs) {
      if (convertTxIds.has(tx.id)) continue;
      if (!transactionMatchesSearch(tx, txSearchQuery, historyLookup)) continue;
      items.push({ kind: 'tx', date: tx.date_string, tx });
    }
    items.sort((a, b) => b.date.localeCompare(a.date));
    const rows = items.map((item) => {
      const tx = item.kind === 'tx' ? item.tx :
        item.group.sell.source_asset_id === assetId ? item.group.sell : item.group.buy;
      const trade = history?.performance.get(tx.id);
      return { ...item, trade, percent: trade?.result[currencyMode]?.percent };
    });
    if (!tradeView) return rows;
    const filtered = rows.filter(({ percent }) =>
      returnFilter === 'all' || (percent != null && (returnFilter === 'gain' ? percent > 0 : percent < 0))
    );
    if (returnOrder !== 'date') {
      filtered.sort((a, b) => {
        if (a.percent == null) return b.percent == null ? 0 : 1;
        if (b.percent == null) return -1;
        return returnOrder === 'best' ? b.percent - a.percent : a.percent - b.percent;
      });
    }
    return filtered;
  }, [
    history, currencyMode, tradeView, returnFilter, returnOrder,
    convertGroups,
    visibleAssetTxs,
    convertTxIds,
    txTypeFilter,
    txSearchQuery,
    historyLookup,
    assetId,
  ]);

  const deleteTx = async (id: string) => {
    if (!(await confirm({ title: 'این تراکنش حذف شود؟', confirmLabel: 'حذف', tone: 'danger' }))) return;
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', id);
      if (error) throw error;
      setTransactions((prev) => prev.filter((tx) => tx.id !== id));
    } catch {
      toast.error('خطا در حذف رکورد.');
    }
  };

  const deleteConvert = async (group: ConvertTransactionGroup) => {
    if (!(await confirm({ title: 'این تبدیل حذف شود؟', description: 'هر دو بخش (فروش و خرید) حذف می‌شوند.', confirmLabel: 'حذف', tone: 'danger' }))) return;
    try {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .in('id', [group.sell.id, group.buy.id]);
      if (error) throw error;
      setTransactions((prev) =>
        prev.filter((tx) => tx.id !== group.sell.id && tx.id !== group.buy.id)
      );
    } catch {
      toast.error('خطا در حذف تبدیل.');
    }
  };

  return (
    <div className="space-y-5 px-(--ds-gutter) pt-1 pb-8">
      <div className="space-y-3">
          {assetTxsSorted.length > 0 && (
            <div className="space-y-2">
              <TransactionHistorySearchBar value={txSearchQuery} onChange={setTxSearchQuery} />
              <TransactionHistoryTypeFilter value={txTypeFilter} onChange={(type) => {
                setTxTypeFilter(type);
                setReturnFilter('all');
                setReturnOrder('date');
              }} />
              {tradeView && (
                <div className="space-y-2 rounded-card bg-panel p-3">
                  <Text variant="caption" tone="muted">
                    فیلتر و مرتب‌سازی بر اساس درصد بازده {currencyMode === 'USD' ? 'دلاری' : 'تومانی'}
                  </Text>
                  <ChipGroup aria-label="نتیجه معامله" value={[returnFilter]} onValueChange={([v]) => v && setReturnFilter(v)}>
                    <Chip value="all">همه</Chip>
                    <Chip value="gain">سودده</Chip>
                    <Chip value="loss">زیان‌ده</Chip>
                  </ChipGroup>
                  <ChipGroup aria-label="ترتیب بازده" value={[returnOrder]} onValueChange={([v]) => v && setReturnOrder(v)}>
                    <Chip value="date">جدیدترین</Chip>
                    <Chip value="best">{txTypeFilter === 'BUY' ? 'بهترین ورود' : 'بیشترین بازده'}</Chip>
                    <Chip value="worst">{txTypeFilter === 'BUY' ? 'بدترین ورود' : 'کمترین بازده'}</Chip>
                  </ChipGroup>
                </div>
              )}
              {!!history.performance.size && (tradeView || txTypeFilter === 'ALL') && (
                <Disclosure title="بازده چطور حساب می‌شود؟">
                  <Text variant="caption" tone="muted">
                    خرید: انگار همهٔ مقدار را تا امروز نگه داشته‌ای. فروش: نسبت به میانگین خرید پیش از آن.
                  </Text>
                </Disclosure>
              )}
            </div>
          )}
          {assetTxsSorted.length === 0 ? (
            <div className="rounded-card bg-panel">
              <EmptyState icon={<ArrowLeftRight />} title="تراکنشی ثبت نشده" />
            </div>
          ) : assetHistoryItems.length === 0 ? (
            <div className="rounded-card bg-panel">
              <EmptyState
                compact
                title={tradeView && returnFilter !== 'all' ? 'معامله‌ای با این فیلتر پیدا نشد' : txSearchQuery.trim() ? 'تراکنشی با این جستجو پیدا نشد' : 'تراکنشی با این نوع نیست'}
              />
            </div>
          ) : (
            <div className="space-y-2">
              {assetHistoryItems.map((item) => {
                if (item.kind === 'convert') {
                  return (
                    <ConvertTransactionCard
                      key={item.group.operationId}
                      group={item.group}
                      assets={assets}
                      onEdit={() => router.push(`/transactions/${item.group.sell.id}/edit`)}
                      onDelete={() => void deleteConvert(item.group)}
                    >
                      <TradeReturn trade={item.trade} />
                    </ConvertTransactionCard>
                  );
                }
                const tx = item.tx;
                const categoryTitle =
                  (tx.type === 'INCOME' || tx.type === 'EXPENSE') && tx.category_id
                    ? categories.find((c) => c.id === tx.category_id)?.name ?? null
                    : null;
                const isAcquire =
                  tx.type === 'BUY' || tx.type === 'INCOME' || (tx.type === 'TRANSFER' && tx.target_asset_id === asset.id);
                const amount =
                  tx.amount ?? (tx.type === 'BUY' || tx.type === 'INCOME' ? tx.target_amount : tx.source_amount);
                return (
                  <List key={tx.id}>
                    <ListRow
                      chevron={false}
                      leading={
                        <Avatar tone={isAcquire ? 'positive' : 'negative'} fallback={isAcquire ? <ArrowDownLeft /> : <ArrowUpLeft />} />
                      }
                      title={[TYPE_LABELS[tx.type] ?? tx.type, categoryTitle].filter(Boolean).join(' · ')}
                      subtitle={[toPersianDigits(tx.date_string), tx.note].filter(Boolean).join(' · ')}
                      trailing={
                        <span className="flex flex-col items-end gap-0.5">
                          <Text variant="callout" weight="semibold" className="tabular">
                            <span dir="ltr">{formatAssetAmount(amount, decimals)}</span> {asset.unit}
                          </Text>
                          {Number(tx.price_toman) > 0 && (
                            <span className="text-caption text-fg-subtle">
                              هر واحد <Amount value={Number(tx.price_toman)} size="xs" compact />
                            </span>
                          )}
                          <span className="flex">
                            <IconButton size="sm" aria-label="ویرایش" icon={<Pencil />} onClick={() => router.push(`/transactions/${tx.id}/edit`)} />
                            <IconButton size="sm" aria-label="حذف" icon={<Trash2 />} onClick={() => void deleteTx(tx.id)} />
                          </span>
                        </span>
                      }
                    />
                    <TradeReturn trade={item.trade} />
                  </List>
                );
              })}
            </div>
          )}
      </div>
      <PositionHistory periods={positionHistory(asset, transactions, usdRate)} />
    </div>
  );
}
