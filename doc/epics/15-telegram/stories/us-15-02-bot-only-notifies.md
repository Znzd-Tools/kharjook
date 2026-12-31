# US-15-02 The bot only notifies

| Field | Value |
| --- | --- |
| ID | US-15-02 |
| Epic | E-15 Notification channels |
| Actor | Telegram user |
| Priority | Must |
| Status | Ready |

## Story

As a user, I want the bot to be a quiet notification channel, so that all money actions stay in the app.

## Outcome

The bot links a chat and sends messages. It has no commands, buttons or menus. Every message to it gets one short answer.

## Acceptance criteria

1. Given any chat, when it sends any text that is not /start with a link token, then the bot answers that it only sends messages, and does nothing else.
2. Given an old button (settle, menu), when it is tapped, then nothing changes.

## Rules

- Four messages go to Telegram: payments (US-16-02), unusual spending (US-16-08), category caps (US-16-05), weekly backup.
- The webhook asks Telegram for `message` updates only.
- `bot_flow` on telegram_connections is no longer used.

## Data

- None.

## API

- Telegram webhook `POST /telegram/webhook`
  - Auth: Telegram webhook secret header
  - Body: Telegram update
  - Success: 200 always (errors are answered in the chat)

## Errors

| Code | When |
| --- | --- |
| 403 | Bad webhook secret |

## Dependencies

- US-15-01

## Test notes

- A text like "هزینه" creates no transaction.
- An old «پرداخت» button pays nothing.
