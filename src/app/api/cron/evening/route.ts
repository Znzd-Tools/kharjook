import { NextResponse } from 'next/server';
import { processEveningReminders } from '@/features/notifications/services/notification-center';
import { processAutoPriceRefresh } from '@/features/notifications/services/server-price-refresh';
import { verifyCronSecret } from '@/features/notifications/api/auth-helpers';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Daily 23:00 Tehran: "record today's expenses" (Telegram + app, per user
 * switch); a second price refresh of the day.
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const r = await processEveningReminders();
    const prices = await processAutoPriceRefresh().catch((e) => ({ assetsUpdated: 0, errors: [`prices:${(e as Error).message}`] }));
    return NextResponse.json({
      ok: true,
      expenseRemindersSent: r.sent,
      pricesUpdated: prices.assetsUpdated,
      errors: [...r.errors, ...prices.errors],
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
