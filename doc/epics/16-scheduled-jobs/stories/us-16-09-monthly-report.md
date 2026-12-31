# US-16-09 Monthly report with fun facts

| Field | Value |
| --- | --- |
| ID | US-16-09 |
| Epic | E-16 Scheduled jobs |
| Actor | Authenticated user |
| Priority | Could |
| Status | Done |

## Story

As a user, I want a short, fun report about last month on the 1st of each Jalali month.

## Content

- App push only.
- Wealth in USD (start → end), month spending in USD vs the month before, best and worst asset by USD price (US-16 monthly review).
- Fun facts (each only when the data makes it meaningful, at most 7): biggest single expense and its share, most expensive day, most frequent category (count and total), days without spending and the longest streak, the priciest weekday, the biggest change by main category vs last month (USD), month spending in grams of gold, average spending per day in USD.

## Code

- Facts (pure, tested): `src/features/monthly-review/month-facts.ts`
- Job: `processMonthlyReview` in `notification-center.ts`. Key `monthly_review`, delivery kind `monthly_review`.
