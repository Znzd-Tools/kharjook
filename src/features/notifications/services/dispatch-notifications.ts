/**
 * 10:00 Tehran job: refresh prices, save the net-worth snapshot, then send
 * each linked Telegram chat its payments message and cap alerts. The bot
 * takes no commands; it only sends.
 */
import { processCategoryCapAlertsForUser } from '@/features/categories/services/category-cap-alerts';
import { buildPaymentView } from '@/features/deadlines/utils/payment-view';
import { buildTimeline } from '@/features/deadlines/utils/timeline';
import { formatMoney } from '@/design-system/lib/format';
import { processAutoPriceRefresh } from '@/features/notifications/services/server-price-refresh';
import { JALALI_WEEKDAY_NAMES } from '@/features/notifications/telegram/utils/format-helpers';
import { sendTelegramMessage, TelegramSendError } from '@/features/notifications/telegram/utils/telegram-client';
import { TEHRAN_TIMEZONE } from '@/features/notifications/utils/jalali-days';
import { isOn } from '@/features/notifications/utils/notification-prefs';
import { buildPaymentsMessage } from '@/features/notifications/utils/payments-message';
import { processPortfolioSnapshots } from '@/features/portfolio-history/services/snapshot-job';
import { createSupabaseAdminClient } from '@/shared/lib/supabase/admin';
import { fetchAllUserTransactions } from '@/shared/lib/supabase/fetch-all-transactions';
import { CURRENCY_META } from '@/features/wallets/constants/currency-meta';
import type { Asset, Check, CurrencyRate, Loan, LoanInstallment, Subscription, TelegramConnection, Transaction, Wallet } from '@/shared/types/domain';
import { formatAssetAmount } from '@/shared/utils/format-asset-amount';
import { formatJalaali, formatJalaaliHuman, jalaaliWeekday, todayJalaaliInTimezone } from '@/shared/utils/jalali';

function rowsOf<T>(result: { data: unknown; error: { message: string } | null }): T[] {
  // A failed read must not look like "nothing to pay".
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []) as T[];
}

async function paymentsMessageFor(userId: string): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  const own = (table: string) => admin.from(table).select('*').eq('user_id', userId);
  const [checksRes, instRes, loansRes, subsRes, walletsRes, ratesRes, assetsRes] = await Promise.all([
    own('checks').eq('status', 'pending').is('deleted_at', null),
    own('loan_installments').eq('is_paid', false).order('due_date_string', { ascending: true }),
    own('loans').is('deleted_at', null),
    own('subscriptions').eq('status', 'active').is('deleted_at', null),
    own('wallets').is('archived_at', null).order('order_index', { ascending: true, nullsFirst: false }),
    own('currency_rates'),
    admin.from('assets').select('id, name, unit').eq('user_id', userId),
  ]);
  const checks = rowsOf<Check>(checksRes);
  const subscriptions = rowsOf<Subscription>(subsRes);
  const loans = new Map(rowsOf<Loan>(loansRes).map((l) => [l.id, l]));
  const installments = rowsOf<LoanInstallment>(instRes).flatMap((i) => {
    const loan = loans.get(i.loan_id);
    if (!loan) return []; // installments of a deleted loan stay in the table
    return [{ ...i, loanTitle: loan.title, loanCurrency: loan.currency, loanAssetId: loan.asset_id, loanWalletId: loan.default_wallet_id ?? loan.auto_income_wallet_id }];
  });
  const today = todayJalaaliInTimezone(TEHRAN_TIMEZONE);
  const items = buildTimeline({ checks, subscriptions, installments }, today);
  if (items.length === 0) return null;

  const transactions = rowsOf<Transaction>(await fetchAllUserTransactions(admin, userId));
  const currencyRates = rowsOf<CurrencyRate>(ratesRes);
  const assets = new Map(rowsOf<Pick<Asset, 'id' | 'name' | 'unit'>>(assetsRes).map((a) => [a.id, a]));
  const usdRate = Number(currencyRates.find((r) => r.currency === 'USD')?.toman_per_unit) || 0;
  const days = new Map<string, number[]>([
    ...checks.map((c) => [`check:${c.id}`, c.reminder_days_before ?? [2]] as const),
    ...subscriptions.map((s) => [`subscription:${s.id}`, s.reminder_days_before ?? []] as const),
    ...installments.map((i) => [`installment:${i.id}`, loans.get(i.loan_id)?.reminder_days_before ?? []] as const),
  ]);

  return buildPaymentsMessage({
    ...buildPaymentView(items, { wallets: rowsOf<Wallet>(walletsRes), transactions, currencyRates, usdRate }),
    dateLabel: `${JALALI_WEEKDAY_NAMES[jalaaliWeekday(today)] ?? ''} ${formatJalaaliHuman(today)}`.trim(),
    items,
    reminderDays: (x) => days.get(x.key) ?? [],
    amountText: (x) => {
      const asset = x.assetId ? assets.get(x.assetId) : null;
      if (x.assetId) return `${formatAssetAmount(x.amount, 4)} ${asset?.unit ?? ''}`.trim();
      if (x.currency === 'IRT') return formatMoney(x.amount, { compact: true }).text;
      if (x.currency === 'USD') return formatMoney(x.amount, { currency: 'USD' }).text;
      return `${x.amount.toLocaleString('fa-IR', { maximumFractionDigits: 2 })} ${CURRENCY_META[x.currency].symbol}`;
    },
  });
}

/** Once a day. Marked as sent only after Telegram took it, so a failed send is tried again. */
async function sendPayments(connection: TelegramConnection): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const userId = connection.user_id;
  const key = `payments:${formatJalaali(todayJalaaliInTimezone(TEHRAN_TIMEZONE))}`;
  const { data: done } = await admin
    .from('notification_deliveries')
    .select('id')
    .eq('user_id', userId)
    .eq('kind', 'loan_reminder')
    .eq('dedup_key', key)
    .maybeSingle();
  if (done) return false;
  const text = await paymentsMessageFor(userId);
  if (!text) return false;
  try {
    await sendTelegramMessage(connection.telegram_chat_id, text);
  } catch (err) {
    if (err instanceof TelegramSendError && err.blocked) {
      await admin.from('telegram_connections').update({ is_active: false }).eq('user_id', userId);
    }
    throw err;
  }
  await admin.from('notification_deliveries').insert({ user_id: userId, kind: 'loan_reminder', dedup_key: key });
  return true;
}

export async function processScheduledNotifications() {
  const prices = await processAutoPriceRefresh();
  const errors = [...prices.errors];
  const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
  // Net-worth history: after prices are fresh, before messages.
  try {
    errors.push(...(await processPortfolioSnapshots()).errors);
  } catch (e) {
    errors.push(`snapshots:${message(e)}`);
  }

  const admin = createSupabaseAdminClient();
  const { data: connections } = await admin.from('telegram_connections').select('*').eq('is_active', true);
  const active = (connections ?? []) as TelegramConnection[];
  const { data: settings } = active.length
    ? await admin.from('notification_settings').select('user_id, channels').in('user_id', active.map((c) => c.user_id))
    : { data: [] };
  const channels = new Map(((settings ?? []) as { user_id: string; channels: unknown }[]).map((r) => [r.user_id, r.channels]));

  let paymentMessagesSent = 0;
  let categoryCapAlertsSent = 0;
  for (const conn of active) {
    const ch = channels.get(conn.user_id);
    if (isOn(ch, 'payments', 'telegram')) {
      try {
        if (await sendPayments(conn)) paymentMessagesSent += 1;
      } catch (e) {
        errors.push(`${conn.user_id}:payments:${message(e)}`);
      }
    }
    if (isOn(ch, 'cap_alert', 'telegram')) {
      try {
        categoryCapAlertsSent += await processCategoryCapAlertsForUser(conn.user_id, conn, isOn(ch, 'cap_alert', 'push'));
      } catch (e) {
        errors.push(`${conn.user_id}:caps:${message(e)}`);
      }
    }
  }

  return {
    paymentMessagesSent,
    categoryCapAlertsSent,
    priceRefreshUsersProcessed: prices.usersProcessed,
    priceRefreshAssetsUpdated: prices.assetsUpdated,
    errors,
  };
}
