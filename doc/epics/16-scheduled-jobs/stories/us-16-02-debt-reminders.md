# US-16-02 Remind about cheques, installments and subscriptions

| Field | Value |
| --- | --- |
| ID | US-16-02 |
| Epic | E-16 Scheduled jobs |
| Actor | Scheduler |
| Priority | Must |
| Status | Ready |

## Story

As a user, I want a reminder on the due date and a few days before, so that I do not miss a payment.

## Outcome

Telegram: at most one message a day, only on a day that needs it. App: one push per item on its due day and reminder days, with «پرداخت شد».

## Acceptance criteria

1. Given an item that is overdue, due today, or on one of its reminder days, when the job runs, then one Telegram message is sent.
2. Given none of these, when the job runs, then nothing is sent.
3. Given the message is sent, then it lists overdue, today, and the next 3 days, each with its amount.
4. Given a wallet cannot pay the listed items, then one line per wallet says how much it lacks.
5. Given the last installment of a loan, then its row says «قسط آخر».
6. Given the job runs again on the same date, then nothing is sent twice.
7. Given Telegram fails, then the day is not marked as sent.

## Rules

- Today is the Jalali date in Asia/Tehran.
- Default reminder_days_before is {2} (options 1, 2, 3, 7, 14).
- Wallet and shortage rules are the same code as the app: `deadlines/utils/payment-view.ts`.
- Message text (pure, tested): `notifications/utils/payments-message.ts`.
- Delivery kinds: loan_reminder with key `payments:<date>` (Telegram), push_reminder (app).

## Data

- `notification_deliveries`: user_id, kind, dedup_key unique together.
- `checks.reminder_days_before`, `loans.reminder_days_before`, `subscriptions.reminder_days_before`.

## API

- Inside the morning job (US-16-01).

## Errors

| Code | When |
| --- | --- |
| Skip | Already delivered is a skip, not a failure. |

## Dependencies

- US-16-01
- US-15-05
- US-09-04
- US-10-02
- US-11-02

## Test notes

- Two runs on the same Tehran date send one message.
