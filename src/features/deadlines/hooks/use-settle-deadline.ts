'use client';

/**
 * One-tap "paid" for a timeline item with exact undo. Uses the same
 * server services as the Telegram bot (via API routes); undo deletes the
 * expense and restores exactly the fields the payment changed.
 * Shared by the برنامه tab and the dashboard.
 */
import { useState } from 'react';
import { toast } from '@/design-system';
import { supabase } from '@/shared/lib/supabase/client';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { postSettle } from '@/features/deadlines/utils/post-settle';
import type { TimelineItem } from '@/features/deadlines/utils/timeline';

const KIND_LABEL = { check: 'چک', installment: 'قسط', subscription: 'اشتراک' } as const;

type Snapshot =
  | { kind: 'check'; id: string; status: string; cleared_at: string | null; paid_transaction_id: string | null }
  | { kind: 'installment'; id: string; paid_amount: number; is_paid: boolean; paid_at: string | null; paid_transaction_id: string | null }
  | { kind: 'subscription'; id: string; next_due_date_string: string };

export function useSettleDeadline(onChanged?: () => Promise<void> | void) {
  const { checks, activeSubscriptions, upcomingDeadlines, refresh } = useData();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const loadLoans = async () => {
    await onChanged?.();
  };

  const snapshotOf = (item: TimelineItem): Snapshot | null => {
    if (item.kind === 'check') {
      const c = checks.find((x) => x.id === item.id);
      return c ? { kind: 'check', id: c.id, status: c.status, cleared_at: c.cleared_at, paid_transaction_id: c.paid_transaction_id } : null;
    }
    if (item.kind === 'installment') {
      const i = upcomingDeadlines.find((x) => x.id === item.id);
      return i
        ? { kind: 'installment', id: i.id, paid_amount: Number(i.paid_amount), is_paid: i.is_paid, paid_at: i.paid_at, paid_transaction_id: i.paid_transaction_id }
        : null;
    }
    const s = activeSubscriptions.find((x) => x.id === item.id);
    return s ? { kind: 'subscription', id: s.id, next_due_date_string: s.next_due_date_string } : null;
  };

  /** False when nothing was undone. */
  const undoOne = async (snap: Snapshot, transactionId: string): Promise<boolean> => {
    // Delete the expense first (subscription_payments rows cascade), then
    // restore exactly the fields the settle changed.
    const del = await supabase.from('transactions').delete().eq('id', transactionId);
    if (del.error) {
      return false;
    }
    if (snap.kind === 'check') {
      await supabase.from('checks').update({ status: snap.status, cleared_at: snap.cleared_at, paid_transaction_id: snap.paid_transaction_id }).eq('id', snap.id);
    } else if (snap.kind === 'installment') {
      await supabase
        .from('loan_installments')
        .update({ paid_amount: snap.paid_amount, is_paid: snap.is_paid, paid_at: snap.paid_at, paid_transaction_id: snap.paid_transaction_id })
        .eq('id', snap.id);
    } else {
      await supabase.from('subscription_payments').delete().eq('transaction_id', transactionId);
      await supabase.from('subscriptions').update({ next_due_date_string: snap.next_due_date_string }).eq('id', snap.id);
    }
    return true;
  };

  /** Newest first, so each row goes back to the state before its payment. */
  const undo = async (paid: { snap: Snapshot; transactionId: string }[]) => {
    let failed = 0;
    for (const p of [...paid].reverse()) if (!(await undoOne(p.snap, p.transactionId))) failed += 1;
    await Promise.all([refresh(), loadLoans()]);
    if (failed === 0) toast.success(paid.length > 1 ? 'پرداخت‌ها برگشت' : 'پرداخت برگشت');
    else toast.error(paid.length > 1 ? `${failed.toLocaleString('fa-IR')} پرداخت برنگشت` : 'برگرداندن انجام نشد');
  };

  /** `paidDate` defaults to today on the server. Returns the new transaction id when the payment was saved. */
  const pay = async (item: TimelineItem, walletId: string | null, amount?: number, paidDate?: string): Promise<string | undefined> => {
    const snap = snapshotOf(item);
    if (!snap) return;
    if (!walletId && !item.assetId) {
      toast.warning('یک کیف پول بساز تا بتوانی پرداخت کنی');
      return;
    }
    setBusyKey(item.key);
    try {
      const res = await postSettle(item.kind, item.id, { walletId, amount, paidDate });
      if ('error' in res) {
        toast.error(res.error);
        return;
      }
      await Promise.all([refresh(), loadLoans()]);
      const txId = res.transactionId;
      toast.success(`${KIND_LABEL[item.kind]} «${item.title}» پرداخت شد`, {
        action: { label: 'برگردان', onClick: () => void undo([{ snap, transactionId: txId }]) },
      });
      return txId;
    } finally {
      setBusyKey(null);
    }
  };

  /**
   * Pay several items one after another; one toast with one undo for all.
   * Stops at the first failure and says what was paid.
   */
  const payAll = async (key: string, title: string, items: TimelineItem[], walletOf: (item: TimelineItem) => string | null): Promise<boolean> => {
    if (items.some((i) => !i.assetId && !walletOf(i))) {
      toast.warning('یک کیف پول بساز تا بتوانی پرداخت کنی');
      return false;
    }
    setBusyKey(key);
    try {
      const paid: { snap: Snapshot; transactionId: string }[] = [];
      let error: string | null = null;
      for (const item of items) {
        const snap = snapshotOf(item);
        if (!snap) continue;
        const res = await postSettle(item.kind, item.id, { walletId: walletOf(item) });
        if ('error' in res) {
          error = `«${item.title}»: ${res.error}`;
          break;
        }
        paid.push({ snap, transactionId: res.transactionId });
      }
      if (paid.length > 0) await Promise.all([refresh(), loadLoans()]);
      const action = paid.length > 0 ? { action: { label: 'برگردان', onClick: () => void undo(paid) } } : undefined;
      const count = paid.length.toLocaleString('fa-IR');
      if (error) toast.error(paid.length > 0 ? `${count} مورد پرداخت شد و بقیه نه. ${error}` : error, action);
      else toast.success(`${title}: ${count} مورد پرداخت شد`, action);
      return !error;
    } finally {
      setBusyKey(null);
    }
  };

  return { pay, payAll, busyKey };
}
