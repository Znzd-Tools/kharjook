# US-06-03 Keep asset replay fields on a new expense

| Field | Value |
| --- | --- |
| ID | US-06-03 |
| Epic | E-06 Transactions |
| Actor | Authenticated user |
| Priority | Must |
| Status | Ready |

## Story

As a user, I want an expense to update holdings, so that the asset history matches the ledger.

## Outcome

Asset-side expenses fill the legacy price fields. A new expense sends no notification (the per-expense alert is removed; see the spending anomaly alert in E-16).

## Acceptance criteria

1. Given an expense whose source is an asset, when it is saved, then asset_id, amount, price_toman, and usd_rate are filled from that asset side.
2. Given any new expense, when the row commits, then no notification is sent.

## Data

- `transactions` legacy columns.

## Dependencies

- US-06-02

## Test notes

- Two creates send no notification.
