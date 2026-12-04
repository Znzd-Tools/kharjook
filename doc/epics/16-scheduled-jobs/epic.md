# E-16 Scheduled jobs

## Goal

Two secret-protected daily jobs (10:00 and 23:00 Asia/Tehran) refresh auto prices and send each notification once, on the channels the user chose (Telegram and/or app push).

## In scope

- Cron authentication
- Due-today notices per type and "N days before" reminders
- Morning summary (prices inside) or weekly report
- Spending anomaly alert
- Category-cap alert
- Monthly report with fun facts
- "Record today's expenses" reminder at 23:00

## Out of scope

- A user-chosen send clock
- Recurring transactions (removed 1405/08)

## Stories

- [US-16-01 Run the daily jobs under a secret](stories/us-16-01-cron-entry.md)
- [US-16-02 Remind about cheques, installments and subscriptions](stories/us-16-02-debt-reminders.md)
- [US-16-03 Send the morning summary or the weekly report](stories/us-16-03-report-digest.md)
- [US-16-05 Alert when a category cap is exceeded](stories/us-16-05-cap-alert.md)
- [US-16-08 Alert on unusual spending](stories/us-16-08-spend-anomaly.md)
- [US-16-09 Monthly report with fun facts](stories/us-16-09-monthly-report.md)
- [US-16-07 Remind at night to record today's expenses](stories/us-16-07-expense-reminder.md)
