import { NextResponse } from 'next/server';
import { processScheduledNotifications } from '@/features/notifications/services/dispatch-notifications';
import { processPushReminders } from '@/features/notifications/push/send-push';
import { processMonthlyReview, processPushOnlyCapAlerts, processSellTargets, processSpendAnomalies, processWeeklyBackups } from '@/features/notifications/services/notification-center';
import { verifyCronSecret } from '@/features/notifications/api/auth-helpers';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Daily jobs (Vercel cron, Tehran time):
 *  - 10:00 (default): due today + "N days before" (Telegram + push), the
 *    morning summary (prices inside), spending anomalies,
 *    caps, price refresh (+ "prices updated"), dollar sell targets,
 *    on Fridays the weekly backup file in Telegram, and on the 1st of each
 *    Jalali month the monthly review in dollars.
 *  The 23:00 expense reminder is /api/cron/evening.
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const result = await processScheduledNotifications();
    // Web Push runs after Telegram and only when VAPID keys are set.
    const push = await processPushReminders();
    await processPushOnlyCapAlerts().catch((e) => push.errors.push(`push-caps:${(e as Error).message}`));
    // Prices were refreshed above: check dollar sell targets.
    const sell = await processSellTargets();
    const anomaly = await processSpendAnomalies();
    const backup = await processWeeklyBackups();
    const review = await processMonthlyReview();
    return NextResponse.json({
      ok: true,
      ...result,
      pushRemindersSent: push.sent,
      sellTargetsSent: sell.sent,
      spendAnomaliesSent: anomaly.sent,
      backupsSent: backup.sent,
      monthlyReviewsSent: review.sent,
      errors: [...result.errors, ...push.errors, ...sell.errors, ...anomaly.errors, ...backup.errors, ...review.errors],
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
