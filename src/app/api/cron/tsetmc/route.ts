import { NextResponse } from 'next/server';
import { processAutoPriceRefresh } from '@/features/notifications/services/server-price-refresh';
import { verifyCronSecret } from '@/features/notifications/api/auth-helpers';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Tehran Stock Exchange fund prices. Vercel cron `45 9 * * 6,0,1,2,3` =
 * 13:15 Asia/Tehran (UTC+3:30, no DST), Saturday to Wednesday; the market
 * closes 12:30. Saves each fund's closing price on its trade date.
 *
 * Manual run:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/tsetmc
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    const result = await processAutoPriceRefresh({ onlyProvider: 'tsetmc' });
    return NextResponse.json({
      ok: true,
      usersProcessed: result.usersProcessed,
      pricesUpdated: result.assetsUpdated,
      errors: result.errors,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
