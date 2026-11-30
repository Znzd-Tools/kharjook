/**
 * Full backup of one user's data as JSON (gzip). Server only (admin client).
 * Secrets and logs are left out: MCP tokens, Telegram link tokens and
 * connections, push keys, delivery and MCP audit logs.
 */
import { gzipSync } from 'node:zlib';
import { createSupabaseAdminClient } from '@/shared/lib/supabase/admin';
import { formatJalaali, todayJalaaliInTimezone } from '@/shared/utils/jalali';

/** Every table with the user's own data (keep in sync with new tables). */
export const BACKUP_TABLES = [
  'transactions',
  'categories',
  'wallets',
  'assets',
  'persons',
  'currency_rates',
  'currency_rate_history',
  'daily_prices',
  'goals',
  'checks',
  'loans',
  'loan_installments',
  'subscriptions',
  'subscription_payments',
  'category_spending_caps',
  'budget_envelopes',
  'budget_allocations',
  'wallet_savings_pots',
  'asset_places',
  'asset_place_holdings',
  'asset_sell_targets',
  'portfolio_snapshots',
  'price_sources',
  'price_source_settings',
  'user_preferences',
  'notification_settings',
] as const;

const PAGE = 1000;

/** Unique sort key per table (its primary key without user_id), for stable pages. */
const ORDER: Partial<Record<(typeof BACKUP_TABLES)[number], string[]>> = {
  currency_rate_history: ['currency', 'date_string'],
  daily_prices: ['asset_id', 'date_string'],
  price_sources: ['slug'],
  price_source_settings: ['slug'],
  notification_settings: [],
  user_preferences: [],
};

async function allRows(table: (typeof BACKUP_TABLES)[number], userId: string): Promise<Record<string, unknown>[]> {
  const admin = createSupabaseAdminClient();
  const out: Record<string, unknown>[] = [];
  const keys = ORDER[table] ?? ['id'];
  for (let from = 0; ; from += PAGE) {
    let q = admin.from(table).select('*').eq('user_id', userId);
    for (const k of keys) q = q.order(k, { ascending: true });
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE) return out;
  }
}

export interface BackupFile {
  name: string;
  data: Uint8Array;
  type: string;
  counts: Record<string, number>;
}

export async function buildBackup(userId: string): Promise<BackupFile> {
  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  for (const t of BACKUP_TABLES) {
    tables[t] = await allRows(t, userId);
    counts[t] = tables[t]!.length;
  }
  const day = formatJalaali(todayJalaaliInTimezone('Asia/Tehran')).replaceAll('/', '-');
  const json = JSON.stringify({ app: 'kharjook', version: 1, created_at: new Date().toISOString(), jalali_date: day, counts, tables });
  return { name: `kharjook-backup-${day}.json.gz`, data: new Uint8Array(gzipSync(json)), type: 'application/gzip', counts };
}
