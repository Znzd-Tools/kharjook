'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ActionSheet,
  Avatar,
  Badge,
  Button,
  DateField,
  EmptyState,
  Field,
  IconButton,
  PickerField,
  SegmentedControl,
  Sheet,
  Skeleton,
  Text,
  TopBar,
  toast,
  useConfirm,
} from '@/design-system';
import { FileText, MoreHorizontal, Plus } from '@/design-system/icons';
import { postSettle } from '@/features/deadlines/utils/post-settle';
import { DeadlineAmount } from '@/features/deadlines/v2/DeadlineAmount';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import { useAuth, useData } from '@/features/portfolio/PortfolioProvider';
import { supabase } from '@/shared/lib/supabase/client';
import type { Check, CheckStatus } from '@/shared/types/domain';
import { formatJalaali, formatJalaaliHuman, parseJalaali, todayJalaali } from '@/shared/utils/jalali';
import { daysBetweenJalaali } from '@/features/notifications/utils/jalali-days';

/** payable: cheques to pay · guarantee: security only · closed: finished (behind a button). */
type FilterKey = 'payable' | 'guarantee' | 'closed';

const STATUS_LABEL: Record<CheckStatus, string> = {
  pending: 'در انتظار',
  cleared: 'وصول شده',
  bounced: 'برگشتی',
  cancelled: 'لغو شده',
};

function daysUntilDue(dueDateString: string, todayStr: string): number | null {
  return daysBetweenJalaali(todayStr, dueDateString);
}

export function ChecksHubView() {
  const router = useRouter();
  const confirm = useConfirm();
  const goBack = useSafeBack('/deadlines');
  const [menuFor, setMenuFor] = useState<Check | null>(null);
  const { user } = useAuth();
  const { wallets, categories, refresh: refreshData } = useData();

  const [checks, setChecks] = useState<Check[]>([]);
  const [filter, setFilter] = useState<FilterKey>('payable');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [settlementTarget, setSettlementTarget] = useState<Check | null>(null);
  const [paidDate, setPaidDate] = useState(() => formatJalaali(todayJalaali()));
  const [settlementWalletId, setSettlementWalletId] = useState<string | null>(null);

  const todayStr = useMemo(() => formatJalaali(todayJalaali()), []);

  const refresh = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('checks')
        .select('*')
        .is('deleted_at', null)
        .order('due_date_string', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      setChecks((data ?? []) as Check[]);
    } catch (error) {
      console.error(error);
      toast.error('خطا در دریافت چک‌ها.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const groups = useMemo(
    () => ({
      payable: checks.filter((c) => c.status === 'pending' && !c.is_guarantee),
      guarantee: checks.filter((c) => c.status === 'pending' && c.is_guarantee),
      closed: checks.filter((c) => c.status !== 'pending'),
    }),
    [checks]
  );
  const filteredChecks = groups[filter];

  const walletItems = useMemo(
    () =>
      wallets.map((wallet) => ({
        id: wallet.id,
        label: `${wallet.name} · ${wallet.currency}`,
      })),
    [wallets]
  );

  const selectedSettlementWallet = wallets.find((wallet) => wallet.id === settlementWalletId) ?? null;

  const openSettle = (check: Check) => {
    setSettlementTarget(check);
    setPaidDate(todayStr);
    setSettlementWalletId(check.wallet_id ?? wallets[0]?.id ?? null);
  };

  const closeSettle = () => {
    setSettlementTarget(null);
    setSettlementWalletId(null);
  };

  const handleSettle = async () => {
    if (!settlementTarget || !settlementWalletId) return;
    setIsSubmitting(true);
    const res = await postSettle('check', settlementTarget.id, { walletId: settlementWalletId, paidDate });
    setIsSubmitting(false);
    if ('error' in res) {
      toast.error(res.error);
      return;
    }
    toast.success('چک تسویه شد و تراکنش ثبت شد.');
    closeSettle();
    await Promise.all([refresh(), refreshData()]);
  };

  const handleMarkBounced = async (check: Check) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('checks')
        .update({ status: 'bounced', updated_at: new Date().toISOString() })
        .eq('id', check.id)
        .eq('status', 'pending');
      if (error) throw error;
      toast.success('چک به‌عنوان برگشتی ثبت شد.');
      await refresh();
    } catch (error) {
      console.error(error);
      toast.error('خطا در ثبت برگشت چک.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkCancelled = async (check: Check) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('checks')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', check.id)
        .eq('status', 'pending');
      if (error) throw error;
      toast.success('چک عودت/لغو شد.');
      await refresh();
    } catch (error) {
      console.error(error);
      toast.error('خطا در عودت چک.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (check: Check) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('checks')
        .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', check.id);
      if (error) throw error;
      toast.success('چک حذف شد.');
      await refresh();
    } catch (error) {
      console.error(error);
      toast.error('خطا در حذف چک.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const statusTone = (check: Check, days: number | null) =>
    check.status === 'pending'
      ? days != null && days < 0
        ? 'negative'
        : days === 0
          ? 'warning'
          : 'info'
      : check.status === 'cleared'
        ? 'positive'
        : check.status === 'bounced'
          ? 'negative'
          : 'neutral';

  return (
    <div className="min-h-full bg-canvas pb-10">
      <TopBar
        onBack={() => goBack()}
        title="چک‌ها"
        actions={
          <Button size="sm" startIcon={<Plus />} onClick={() => router.push('/deadlines/checks/new')}>
            چک جدید
          </Button>
        }
      />
      <div className="space-y-4 px-(--ds-gutter)">
        {filter === 'closed' ? (
          <div className="flex items-center justify-between gap-2">
            <Text variant="callout" weight="semibold">
              چک‌های بسته‌شده
            </Text>
            <Button size="sm" variant="ghost" onClick={() => setFilter('payable')}>
              بازگشت
            </Button>
          </div>
        ) : (
          <SegmentedControl
            aria-label="نوع چک"
            value={filter}
            onValueChange={(v) => setFilter(v as FilterKey)}
            options={[
              { value: 'payable', label: `پرداختی (${groups.payable.length.toLocaleString('fa-IR')})` },
              { value: 'guarantee', label: `ضمانت (${groups.guarantee.length.toLocaleString('fa-IR')})` },
            ]}
          />
        )}

        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-24 rounded-card" />
            <Skeleton className="h-24 rounded-card" />
          </div>
        ) : filteredChecks.length === 0 ? (
          <div className="rounded-card bg-panel">
            <EmptyState
              icon={<FileText />}
              title={filter === 'payable' ? 'چک پرداختی در انتظاری نداری' : filter === 'guarantee' ? 'چک ضمانتی نداری' : 'چک بسته‌شده‌ای نیست'}
              description={
                filter === 'payable'
                  ? 'چک‌های صادره را با تاریخ سررسید ثبت کن تا سررسید را از دست ندهی.'
                  : filter === 'guarantee'
                    ? 'چکی که برای ضمانت دادی اینجا می‌آید و جزو پرداخت‌ها حساب نمی‌شود.'
                    : undefined
              }
              action={
                filter === 'closed' ? undefined : (
                  <Button onClick={() => router.push(filter === 'guarantee' ? '/deadlines/checks/new?guarantee=1' : '/deadlines/checks/new')}>
                    {filter === 'guarantee' ? 'ثبت چک ضمانت' : 'ثبت چک'}
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredChecks.map((check) => {
              const category = check.category_id ? categories.find((c) => c.id === check.category_id) : null;
              const due = parseJalaali(check.due_date_string);
              const days = daysUntilDue(check.due_date_string, todayStr);
              return (
                <li key={check.id} className="space-y-3 rounded-card bg-panel p-4" aria-label={`چک ${check.title}`}>
                  <div className="flex items-start gap-3">
                    <Avatar tone="peach" fallback={<FileText />} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <Text variant="callout" className="truncate font-semibold">
                          {check.title}
                        </Text>
                        <DeadlineAmount value={Number(check.amount)} currency={check.currency} />
                      </div>
                      <Text variant="caption" tone="subtle" className="truncate">
                        {[check.bank_name, check.check_number ? `#${check.check_number}` : null, category?.name].filter(Boolean).join(' · ') || '—'}
                      </Text>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {check.is_guarantee && check.status === 'pending' ? (
                          <Badge tone="info">ضمانت</Badge>
                        ) : (
                          <Badge tone={statusTone(check, days)}>{STATUS_LABEL[check.status]}</Badge>
                        )}
                        <Text variant="caption" tone="muted">
                          سررسید {due ? formatJalaaliHuman(due) : check.due_date_string}
                        </Text>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    {check.status === 'pending' && !check.is_guarantee && (
                      <Button size="sm" variant="soft" disabled={isSubmitting} onClick={() => openSettle(check)}>
                        تسویه
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" render={<Link href={`/deadlines/checks/${check.id}/edit`} />} nativeButton={false}>
                      ویرایش
                    </Button>
                    <IconButton size="sm" aria-label={`گزینه‌های ${check.title}`} icon={<MoreHorizontal />} onClick={() => setMenuFor(check)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {filter !== 'closed' && groups.closed.length > 0 && (
          <Button variant="ghost" fullWidth onClick={() => setFilter('closed')}>
            چک‌های بسته‌شده ({groups.closed.length.toLocaleString('fa-IR')})
          </Button>
        )}
      </div>

      <ActionSheet
        open={menuFor !== null}
        onOpenChange={(o) => !o && setMenuFor(null)}
        title={menuFor?.title}
        actions={
          menuFor
            ? [
                ...(menuFor.status === 'pending' && !menuFor.is_guarantee
                  ? [{ key: 'bounce', label: 'برگشت خورد', onSelect: () => void handleMarkBounced(menuFor) }]
                  : []),
                ...(menuFor.status === 'pending'
                  ? [{ key: 'cancel', label: menuFor.is_guarantee ? 'ضمانت برگشت داده شد' : 'عودت / لغو', onSelect: () => void handleMarkCancelled(menuFor) }]
                  : []),
                {
                  key: 'delete',
                  label: 'حذف چک',
                  tone: 'danger' as const,
                  onSelect: async () => {
                    const target = menuFor;
                    const ok = await confirm({ title: `چک «${target.title}» حذف شود؟`, confirmLabel: 'حذف', tone: 'danger' });
                    if (ok) void handleDelete(target);
                  },
                },
              ]
            : []
        }
      />

      <Sheet
        open={settlementTarget !== null}
        onOpenChange={(o) => !o && closeSettle()}
        title={settlementTarget ? `تسویه چک «${settlementTarget.title}»` : ''}
        footer={
          <Button fullWidth size="lg" loading={isSubmitting} disabled={!settlementWalletId} onClick={() => void handleSettle()}>
            {selectedSettlementWallet ? `ثبت تسویه از ${selectedSettlementWallet.name}` : 'ثبت تسویه'}
          </Button>
        }
      >
        <div className="space-y-4">
          {settlementTarget && (
            <div className="flex items-center justify-between rounded-card bg-sunken p-3">
              <Text variant="caption" tone="subtle">
                مبلغ چک
              </Text>
              <DeadlineAmount value={Number(settlementTarget.amount)} currency={settlementTarget.currency} />
            </div>
          )}
          <Field label="پرداخت از">
            <PickerField
              title="کیف پول پرداخت"
              options={walletItems.map((w) => ({ value: w.id, label: w.label }))}
              value={settlementWalletId}
              onValueChange={setSettlementWalletId}
            />
          </Field>
          <Field label="روز پرداخت">
            <DateField value={paidDate} onValueChange={setPaidDate} />
          </Field>
        </div>
      </Sheet>
    </div>
  );
}
