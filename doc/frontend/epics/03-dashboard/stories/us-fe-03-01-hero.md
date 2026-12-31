# US-FE-03-01 Show portfolio value and rate warnings

| Field | Value |
| --- | --- |
| ID | US-FE-03-01 |
| Epic | E-FE-03 Dashboard |
| Actor | Authenticated user |
| Priority | Must |
| Status | Ready |

## Story

As a signed-in user, I want the home hero to show total, assets, and cash, so that I see the portfolio the server calculated.

## Outcome

Home shows the portfolio card, near payments and last transactions.

## Acceptance criteria

1. Given data, when home loads, then I see the total in Toman, the same in USD, and my debt as a small line.
2. Given an asset excluded from balance, then its value is not in the total.
3. Given a missing rate or an old price, then one line names it and opens prices.
4. Given no USD rate, then the USD line is a link to enter it.
5. Given the eye button, then every amount is hidden and this is remembered.

## Rules

- Shortcuts are saved in `user_preferences.dashboard_layout.shortcuts`. Keys of removed screens are dropped. Saving keeps the other fields.
- Total = `dashboard/hooks/use-portfolio-value.ts`.

## Data

- Display currency applied to returned toman and USD fields.

## API

- `GET /portfolio`, `GET /dashboard`

## Errors

| Code | When |
| --- | --- |
| banner | Failed load with retry |

## Dependencies

- US-14-01
- US-FE-01-01

## Test notes

- A missing-rate warning is visible and its target is the prices screen.
