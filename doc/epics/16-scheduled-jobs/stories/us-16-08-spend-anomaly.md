# US-16-08 Alert on unusual spending

| Field | Value |
| --- | --- |
| ID | US-16-08 |
| Epic | E-16 Scheduled jobs |
| Actor | Authenticated user |
| Priority | Should |
| Status | Done |

## Story

As a user, I want a notice when a main expense category is far above its usual week, so that I see a problem without setting limits.

## Rules

- Runs in the 10:00 job. Window: the last 7 days, ending yesterday (today does not count).
- "Usual" is the average of the 8 weeks before the window. Sub-categories roll up to the main category.
- Alert when the window is at least 2 times the usual week and at least 1,000,000 toman above it.
- The category must have spending in at least 3 of the 8 weeks (a habit, not a one-off).
- At most 2 alerts a day, biggest ratio first. One alert per category per 7 days.
- Key `spend_anomaly`; default on for Telegram and app. Delivery kind `spend_anomaly`, dedup key `<category id>:<date>`.

## Code

- Rules (pure, tested): `src/features/notifications/utils/spend-anomaly.ts`
- Job: `processSpendAnomalies` in `notification-center.ts`
