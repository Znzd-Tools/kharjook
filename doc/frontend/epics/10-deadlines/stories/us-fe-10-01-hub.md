# US-FE-10-01 Plan tab: due items, loans, debts

| Field | Value |
| --- | --- |
| ID | US-FE-10-01 |
| Epic | E-FE-10 Deadlines |
| Actor | Authenticated user |
| Priority | Must |
| Status | Ready |

## Story

As a signed-in user, I want the Plan tab to show what is due first, with loans and debts one tap away, so that I do not scroll.

## Outcome

Plan is one list by date. The header shows the total to the end of the month. Loans, cheques, subscriptions, persons and debts are in the «مدیریت» menu.

## Acceptance criteria

1. Given the tab, when it opens, then payments are grouped by day, overdue first.
2. Given two installments of one provider on one day, then they are one row; «پرداخت همه» asks once, pays all, and one undo returns all.
3. Given the last installment of a loan, then the row says «قسط آخر».
4. Given the wallet cannot pay an item in the next 7 days, then the row says how much it lacks.
5. Given a Lira subscription, then it shows ₺, never «تومان».

## Rules

- One button adds the next month to the list.

## Data

- None.

## API

- Reads deadlines; pay uses the settle calls.

## Errors

| Code | When |
| --- | --- |
| — | Toast with undo after pay. |

## Dependencies

- US-FE-10-03
- US-FE-10-05
- US-FE-10-06

## Test notes

- e2e/tests/plan.spec.ts
