# US-FE-14-04 Choose what to be told and where

| Field | Value |
| --- | --- |
| ID | US-FE-14-04 |
| Epic | E-FE-14 Settings |
| Actor | Authenticated user |
| Priority | Must |
| Status | Ready |

## Story

As a signed-in user, I want a short list of notifications with where each goes, so that I can change one in two taps.

## Outcome

Two channels, then five rows. Each row shows when it comes and «تلگرام و اپ» / «تلگرام» / «اپ» / «خاموش». Tap → a sheet with one sentence and the switches of the channels it has.

## Acceptance criteria

1. Given defaults, when I open the page, then every row is on.
2. Given I switch the app off for «پرداخت‌ها», when I close the sheet, then the row shows «تلگرام».
3. Given «پشتیبان هفتگی», then there is no app switch. Given «گزارش ماه», then there is no Telegram switch.
4. Given a save fails, then the switch goes back and a toast says so.

## Rules

- Rows: پرداخت‌ها, خرج غیرعادی, سقف دسته‌ها, پشتیبان هفتگی, گزارش ماه.

## Data

- None.

## API

- `GET/PUT /notifications/channels` (US-15-05).

## Errors

| Code | When |
| --- | --- |
| — | Toast and rollback. |

## Dependencies

- US-15-05

## Test notes

- e2e/tests/extras.spec.ts
