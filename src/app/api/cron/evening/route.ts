import { NextResponse } from 'next/server';
import { processAutoPriceRefresh } from '@/features/notifications/services/server-price-refresh';
import { verifyCronSecret } from '@/features/notifications/api/auth-helpers';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Daily 23:00 Tehran: the second price refresh of the day. Sends nothing. */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const prices = await processAutoPriceRefresh();
    return NextResponse.json({ ok: true, pricesUpdated: prices.assetsUpdated, errors: prices.errors });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
