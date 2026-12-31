# US-15-05 Choose channels per notification

| Field | Value |
| --- | --- |
| ID | US-15-05 |
| Epic | E-15 Notification channels |
| Actor | Authenticated user |
| Priority | Must |
| Status | Ready |

## Story

As a user, I want to choose, for each notification, Telegram and/or the app, so that I only get what I want where I want it.

## Outcome

One switch per notification and channel. Missing keys use defaults.

## Acceptance criteria

1. Given a user with no settings, when I read them, then every switch is on.
2. Given I flip one channel of one notification, when I read again, then every other switch is unchanged.
3. Given backup, then only Telegram is offered. Given monthly_review, then only the app is offered.

## Rules

- Keys: payments, spend_anomaly, cap_alert, backup, monthly_review.
- Unknown and removed keys, and non-boolean values, are dropped.
- A switch that is off skips its send. It does not delete past deliveries.

## Data

- `notification_settings.channels` (jsonb). The report_* and show_* columns are no longer used.

## API

- `GET /notifications/channels`
  - Success: 200 `{ channels, telegram: { connected, username }, push: { configured } }`
- `PUT /notifications/channels` (body: `{ channels }`)

## Errors

| Code | When |
| --- | --- |
| 401 | No session |

## Dependencies

- US-01-04
- US-15-01
- US-15-03

## Test notes

- Turning payments off in the app leaves Telegram as it was.
