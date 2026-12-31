/**
 * Notification center jobs that go to BOTH channels (Telegram + app push),
 * each switched per user in Settings (notification_settings.channels).
 *  - expense_reminder: "did you record today's expenses?" (23:00 job)
 */
import { createSupabaseAdminClient } from '@/shared/lib/supabase/admin';
import { addDays, formatJalaali, jalaaliWeekday, parseJalaali, todayJalaaliInTimezone } from '@/shared/utils/jalali';
import type { NotificationDeliveryKind, TelegramConnection } from '@/shared/types/domain';
import { sendTelegramDocument, sendTelegramMessage } from '@/features/notifications/telegram/utils/telegram-client';
import { buildBackup } from '@/features/backup/build-backup';
import { buildMonthlyReview, previousMonth, reviewLines, type ReviewSnapshot } from '@/features/monthly-review/monthly-review';
import { monthFacts, type FactTx } from '@/features/monthly-review/month-facts';
import { formatTelegramMoney } from '@/features/notifications/telegram/utils/format-helpers';
import { isPushConfigured, sendPushToUser } from '@/features/notifications/push/send-push';
import { isOn, type NotifKey } from '@/features/notifications/utils/notification-prefs';
import { processCategoryCapAlertsForUser } from '@/features/categories/services/category-cap-alerts';
import { loadBook } from '@/features/mcp/book';
import { anomalyMessage, findSpendAnomalies, ANOMALY_RULES, type AnomalyCategory } from '@/features/notifications/utils/spend-anomaly';
import { daysBetweenJalaali } from '@/features/notifications/utils/jalali-days';
import { formatMoney } from '@/design-system/lib/format';
import { computeAssetPnl } from '@/features/reports/utils/asset-pnl';
import { activeProfitPctUsd, decide, formatCurrent, formatTargetValue, isStopLoss, SELL_KIND_LABEL, type SellTarget } from '@/features/sell-targets/utils/sell-targets';

const TEHRAN = 'Asia/Tehran';
const fa = (n: number) => n.toLocaleString('fa-IR');

interface UserCtx {
  channels: unknown;
  connection: TelegramConnection | null;
  hasPush: boolean;
}

async function loadUsers(userIds?: string[]): Promise<Map<string, UserCtx>> {
  const admin = createSupabaseAdminClient();
  const settingsQ = admin.from('notification_settings').select('user_id, channels');
  const connQ = admin.from('telegram_connections').select('*').eq('is_active', true);
  const pushQ = admin.from('push_subscriptions').select('user_id');
  const [settings, conns, pushes] = await Promise.all([
    userIds ? settingsQ.in('user_id', userIds) : settingsQ,
    userIds ? connQ.in('user_id', userIds) : connQ,
    userIds ? pushQ.in('user_id', userIds) : pushQ,
  ]);
  const ids = new Set<string>(userIds ?? []);
  for (const r of (settings.data ?? []) as { user_id: string }[]) ids.add(r.user_id);
  for (const r of (conns.data ?? []) as { user_id: string }[]) ids.add(r.user_id);
  for (const r of (pushes.data ?? []) as { user_id: string }[]) ids.add(r.user_id);
  const out = new Map<string, UserCtx>();
  for (const id of ids) {
    const st = ((settings.data ?? []) as { user_id: string; channels: unknown }[]).find((r) => r.user_id === id);
    out.set(id, {
      channels: st?.channels ?? {},
      connection: ((conns.data ?? []) as TelegramConnection[]).find((c) => c.user_id === id) ?? null,
      hasPush: ((pushes.data ?? []) as { user_id: string }[]).some((p) => p.user_id === id),
    });
  }
  return out;
}

/** Claim a delivery slot. True only for the first caller (unique key); a real DB error throws. */
async function once(userId: string, kind: NotificationDeliveryKind, key: string): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('notification_deliveries').insert({ user_id: userId, kind, dedup_key: key });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw new Error(`delivery ${kind}: ${error.message}`);
}

/** Send one message to the channels the user turned on for `key`. */
async function deliver(
  userId: string,
  ctx: UserCtx,
  key: NotifKey,
  msg: { telegram: string; title: string; body: string; url: string; tag: string }
): Promise<number> {
  let sent = 0;
  if (ctx.connection && isOn(ctx.channels, key, 'telegram')) {
    try {
      await sendTelegramMessage(ctx.connection.telegram_chat_id, msg.telegram);
      sent++;
    } catch (e) {
      console.error('telegram', key, (e as Error).message);
    }
  }
  if (ctx.hasPush && isPushConfigured() && isOn(ctx.channels, key, 'push')) {
    sent += await sendPushToUser(userId, { title: msg.title, body: msg.body, url: msg.url, tag: msg.tag });
  }
  return sent;
}

/** 23:00 Tehran: remind to record today's expenses. */
export async function processEveningReminders(): Promise<{ sent: number; errors: string[] }> {
  const users = await loadUsers();
  const today = formatJalaali(todayJalaaliInTimezone(TEHRAN));
  const admin = createSupabaseAdminClient();
  const errors: string[] = [];
  let sent = 0;
  for (const [userId, ctx] of users) {
    const wants = isOn(ctx.channels, 'expense_reminder', 'telegram') || isOn(ctx.channels, 'expense_reminder', 'push');
    if (!wants) continue;
    try {
      if (!(await once(userId, 'expense_reminder', today))) continue;
      const { data } = await admin
        .from('transactions')
        .select('amount_toman_at_time')
        .eq('user_id', userId)
        .eq('type', 'EXPENSE').eq('is_loan_flow', false)
        .eq('date_string', today);
      const rows = (data ?? []) as { amount_toman_at_time: number | null }[];
      const total = rows.reduce((s, r) => s + (Number(r.amount_toman_at_time) || 0), 0);
      const body =
        rows.length > 0
          ? `امروز ${fa(rows.length)} هزینه ثبت کردی · جمع ${formatTelegramMoney(total, 'TOMAN')}. چیزی جا نمانده؟`
          : 'امروز هیچ هزینه‌ای ثبت نکردی. اگر خرجی داشتی، همین حالا ثبتش کن.';
      sent += await deliver(userId, ctx, 'expense_reminder', {
        telegram: `🌙 ${body}`,
        title: 'ثبت هزینه‌های امروز',
        body,
        url: '/transactions/new?type=EXPENSE',
        tag: `expense:${today}`,
      });
    } catch (e) {
      errors.push(`${userId}:${(e as Error).message}`);
    }
  }
  return { sent, errors };
}

/**
 * Cap alerts for users who get them only in the app (the Telegram loop in
 * dispatch-notifications already sends both channels when Telegram is on).
 */
export async function processPushOnlyCapAlerts(): Promise<number> {
  if (!isPushConfigured()) return 0;
  const users = await loadUsers();
  let sent = 0;
  for (const [userId, ctx] of users) {
    if (!ctx.hasPush || !isOn(ctx.channels, 'cap_alert', 'push')) continue;
    if (ctx.connection && isOn(ctx.channels, 'cap_alert', 'telegram')) continue;
    try {
      sent += await processCategoryCapAlertsForUser(userId, null, true);
    } catch (e) {
      console.error('push cap alerts', userId, (e as Error).message);
    }
  }
  return sent;
}

/**
 * Sell targets (dollar only). Run after a price refresh (10:00 and 23:00).
 * A reached target warns once and is disarmed; it arms again when the value
 * moves 3% back (see sell-targets utils).
 */
export async function processSellTargets(): Promise<{ sent: number; errors: string[] }> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from('asset_sell_targets').select('*');
  if (error) return { sent: 0, errors: [`sell_targets:${error.message}`] };
  const targets = (data ?? []) as SellTarget[];
  const byUser = new Map<string, SellTarget[]>();
  for (const t of targets) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t]);
  if (byUser.size === 0) return { sent: 0, errors: [] };
  const users = await loadUsers([...byUser.keys()]);
  const todayStr = formatJalaali(todayJalaaliInTimezone(TEHRAN));
  const errors: string[] = [];
  let sent = 0;
  for (const [userId, list] of byUser) {
    try {
      const book = await loadBook(userId);
      const ctx = users.get(userId);
      for (const t of list) {
        const asset = book.assets.find((a) => a.id === t.asset_id);
        if (!asset) continue; // archived or deleted
        const pnl = computeAssetPnl(asset, book.transactions, book.dailyPrices, book.usdRate, todayStr);
        const market = {
          priceUsd: Number(asset.price_usd) > 0 ? Number(asset.price_usd) : null,
          profitPctUsd: activeProfitPctUsd(pnl.active),
        };
        const action = decide(t, market, pnl.holdings);
        if (action === 'rearm') {
          await admin.from('asset_sell_targets').update({ armed: true, updated_at: new Date().toISOString() }).eq('id', t.id);
          continue;
        }
        if (action !== 'warn') continue;
        await admin.from('asset_sell_targets').update({ armed: false, triggered_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', t.id);
        if (!ctx) continue;
        const stop = isStopLoss(t.kind);
        const profit = market.profitPctUsd != null ? ` · سود فعال دلاری: ${formatCurrent('profit_pct', market)}` : '';
        const head = stop ? `${asset.name} به حد ضرر رسید` : `${asset.name} به هدف فروش رسید`;
        const line = `${SELL_KIND_LABEL[t.kind]} ${formatTargetValue(t.kind, Number(t.value))} · الان ${formatCurrent(t.kind, market)}${t.kind === 'profit_pct' || t.kind === 'loss_pct' ? '' : profit}`;
        sent += await deliver(userId, ctx, 'sell_target', {
          telegram: `${stop ? '⚠️' : '🎯'} ${head}\n${line}${t.note ? `\n${t.note}` : ''}`,
          title: head,
          body: line,
          url: `/assets/${asset.id}`,
          tag: `sell:${t.id}`,
        });
      }
    } catch (e) {
      errors.push(`${userId}:${(e as Error).message}`);
    }
  }
  return { sent, errors };
}

/**
 * Fridays (Tehran), 10:00 job: send each user a full backup file in Telegram.
 * Once per Friday (delivery log). Telegram only: a push cannot carry a file.
 */
export async function processWeeklyBackups(force = false): Promise<{ sent: number; errors: string[] }> {
  const today = todayJalaaliInTimezone(TEHRAN);
  if (!force && jalaaliWeekday(today) !== 6) return { sent: 0, errors: [] };
  const users = await loadUsers();
  const key = formatJalaali(today);
  const errors: string[] = [];
  let sent = 0;
  for (const [userId, ctx] of users) {
    if (!ctx.connection || !isOn(ctx.channels, 'backup', 'telegram')) continue;
    try {
      if (!(await once(userId, 'backup', key))) continue;
      const file = await buildBackup(userId);
      const caption = `🗄 پشتیبان هفتگی خرجوک · ${fa(file.counts.transactions ?? 0)} تراکنش\nاین فایل همه‌ی داده‌هایت است؛ نگهش دار.`;
      await sendTelegramDocument(ctx.connection.telegram_chat_id, file, caption);
      sent++;
    } catch (e) {
      errors.push(`backup:${userId}:${(e as Error).message}`);
    }
  }
  return { sent, errors };
}

/**
 * 1st of each Jalali month (10:00 job): last month in dollars — wealth,
 * spending vs the month before, best / worst asset by USD price.
 */
export async function processMonthlyReview(force = false): Promise<{ sent: number; errors: string[] }> {
  const today = todayJalaaliInTimezone(TEHRAN);
  if (!force && today.jd !== 1) return { sent: 0, errors: [] };
  const range = previousMonth(today.jy, today.jm);
  const startDate = parseJalaali(range.start)!;
  const prevRange = previousMonth(startDate.jy, startDate.jm);
  const from = formatJalaali(addDays(parseJalaali(range.before)!, -40));
  const users = await loadUsers();
  const admin = createSupabaseAdminClient();
  const errors: string[] = [];
  let sent = 0;
  for (const [userId, ctx] of users) {
    const wants = isOn(ctx.channels, 'monthly_review', 'telegram') || isOn(ctx.channels, 'monthly_review', 'push');
    if (!wants) continue;
    try {
      if (!(await once(userId, 'monthly_review', range.start))) continue;
      const txCols = 'date_string, amount_usd_at_time, amount_toman_at_time, category_id, note';
      const [snaps, spend, prevSpend, assets, cats, rates] = await Promise.all([
        admin.from('portfolio_snapshots').select('date_string, total_usd, by_asset').eq('user_id', userId).gte('date_string', from).lte('date_string', range.end),
        admin.from('transactions').select(txCols).eq('user_id', userId).eq('type', 'EXPENSE').eq('is_loan_flow', false).gte('date_string', range.start).lte('date_string', range.end),
        admin.from('transactions').select(txCols).eq('user_id', userId).eq('type', 'EXPENSE').eq('is_loan_flow', false).gte('date_string', prevRange.start).lte('date_string', prevRange.end),
        admin.from('assets').select('id, name, unit, price_toman').eq('user_id', userId),
        admin.from('categories').select('id, name, parent_id').eq('user_id', userId),
        admin.from('currency_rates').select('currency, toman_per_unit').eq('user_id', userId),
      ]);
      const sum = (rows: { amount_usd_at_time: number | null }[] | null) => (rows ?? []).reduce((s, r) => s + (Number(r.amount_usd_at_time) || 0), 0);
      const prevRows = (prevSpend.data ?? []) as { amount_usd_at_time: number | null }[];
      const review = buildMonthlyReview({
        range,
        snapshots: (snaps.data ?? []) as ReviewSnapshot[],
        spendUsd: sum(spend.data as { amount_usd_at_time: number | null }[]),
        prevSpendUsd: prevRows.length ? sum(prevRows) : null,
      });
      const assetRows = (assets.data ?? []) as { id: string; name: string; unit: string | null; price_toman: number | null }[];
      const names = new Map(assetRows.map((a) => [a.id, a.name]));
      const [title, ...rest] = reviewLines(review, (id) => names.get(id) ?? 'دارایی');
      const catRows = (cats.data ?? []) as { id: string; name: string; parent_id: string | null }[];
      const catById = new Map(catRows.map((c) => [c.id, c]));
      const rootOf = (id: string) => {
        let c = catById.get(id);
        for (let k = 0; k < 5 && c?.parent_id && catById.has(c.parent_id); k++) c = catById.get(c.parent_id);
        return c?.id ?? id;
      };
      type TxRow = { date_string: string; amount_usd_at_time: number | null; amount_toman_at_time: number | null; category_id: string | null; note: string | null };
      const toFacts = (rows: TxRow[] | null): FactTx[] =>
        (rows ?? []).map((r) => ({ date_string: r.date_string, toman: Number(r.amount_toman_at_time) || 0, usd: Number(r.amount_usd_at_time) || 0, categoryId: r.category_id, note: r.note }));
      const end = parseJalaali(range.end)!;
      const days = Array.from({ length: end.jd }, (_, k) => formatJalaali({ jy: end.jy, jm: end.jm, jd: k + 1 }));
      const gold = assetRows.find((a) => a.name.includes('طلا') && (a.unit ?? '').includes('گرم') && Number(a.price_toman) > 0);
      const usdRate = Number(((rates.data ?? []) as { currency: string; toman_per_unit: number }[]).find((r) => r.currency === 'USD')?.toman_per_unit) || null;
      const facts = monthFacts({
        days,
        expenses: toFacts(spend.data as TxRow[]),
        prevExpenses: toFacts(prevSpend.data as TxRow[]),
        categoryName: (id) => catById.get(id)?.name ?? 'بدون دسته',
        rootOf,
        goldGramToman: gold ? Number(gold.price_toman) : null,
        usdRate,
      }).slice(0, 7);
      sent += await deliver(userId, ctx, 'monthly_review', {
        telegram: [title, ...rest, '', '🎉 فکت‌های ماه', ...facts].join('\n'),
        title: title!.replace('🗓 ', ''),
        body: rest.join(' · '),
        url: '/pnl',
        tag: `review:${range.start}`,
      });
    } catch (e) {
      errors.push(`review:${userId}:${(e as Error).message}`);
    }
  }
  return { sent, errors };
}

/**
 * 10:00 Tehran: spending anomaly per main expense category (last 7 days vs
 * the average of the 8 weeks before). One alert per category per 7 days.
 */
export async function processSpendAnomalies(): Promise<{ sent: number; errors: string[] }> {
  const users = await loadUsers();
  const today = todayJalaaliInTimezone(TEHRAN);
  const todayStr = formatJalaali(today);
  const from = formatJalaali(addDays(today, -(ANOMALY_RULES.baselineWeeks + 1) * 7));
  const weekAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const admin = createSupabaseAdminClient();
  const errors: string[] = [];
  let sent = 0;
  for (const [userId, ctx] of users) {
    if (!isOn(ctx.channels, 'spend_anomaly', 'telegram') && !isOn(ctx.channels, 'spend_anomaly', 'push')) continue;
    try {
      const [txs, cats, recent] = await Promise.all([
        admin.from('transactions').select('date_string, category_id, amount_toman_at_time').eq('user_id', userId).eq('type', 'EXPENSE').eq('is_loan_flow', false).gte('date_string', from).lt('date_string', todayStr),
        admin.from('categories').select('id, name, parent_id').eq('user_id', userId).eq('kind', 'expense'),
        admin.from('notification_deliveries').select('dedup_key').eq('user_id', userId).eq('kind', 'spend_anomaly').gte('sent_at', weekAgoIso),
      ]);
      const rows = (txs.data ?? []) as { date_string: string; category_id: string | null; amount_toman_at_time: number | null }[];
      const categories: AnomalyCategory[] = ((cats.data ?? []) as { id: string; name: string; parent_id: string | null }[]).map((c) => ({ id: c.id, name: c.name, parentId: c.parent_id }));
      const anomalies = findSpendAnomalies(
        rows.map((r) => ({ daysAgo: daysBetweenJalaali(r.date_string, todayStr) ?? -1, categoryId: r.category_id, toman: Number(r.amount_toman_at_time) || 0 })),
        categories
      );
      const alerted = new Set(((recent.data ?? []) as { dedup_key: string }[]).map((r) => r.dedup_key.split(':')[0]));
      for (const a of anomalies) {
        if (alerted.has(a.categoryId)) continue;
        if (!(await once(userId, 'spend_anomaly', `${a.categoryId}:${todayStr}`))) continue;
        const m = anomalyMessage(a, (t) => formatMoney(t, { compact: true }).text);
        sent += await deliver(userId, ctx, 'spend_anomaly', { ...m, url: `/reports/cashflow?tab=expense&period=week`, tag: `anomaly:${a.categoryId}` });
      }
    } catch (e) {
      errors.push(`anomaly:${userId}:${(e as Error).message}`);
    }
  }
  return { sent, errors };
}
