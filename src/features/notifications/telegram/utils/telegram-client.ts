const TELEGRAM_API = 'https://api.telegram.org';

export type TelegramParseMode = 'HTML' | 'Markdown' | 'MarkdownV2';

export class TelegramSendError extends Error {
  constructor(
    message: string,
    readonly chatId: number,
    readonly blocked: boolean
  ) {
    super(message);
    this.name = 'TelegramSendError';
  }
}

async function telegramPost(method: string, body: Record<string, unknown>): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  return fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  replyMarkup?: { remove_keyboard: true },
  options?: { parse_mode?: TelegramParseMode }
): Promise<void> {
  const res = await telegramPost('sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(options?.parse_mode ? { parse_mode: options.parse_mode } : {}),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });

  if (!res.ok) {
    const body = await res.text();
    const blocked =
      res.status === 403 ||
      body.includes('bot was blocked') ||
      body.includes('user is deactivated');
    throw new TelegramSendError(
      `Telegram send failed (${res.status}): ${body}`,
      chatId,
      blocked
    );
  }
}

export async function setTelegramWebhook(webhookUrl: string): Promise<void> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const res = await telegramPost('setWebhook', {
    url: webhookUrl,
    secret_token: secret || undefined,
    allowed_updates: ['message'],
  });
  if (!res.ok) {
    throw new Error(`setWebhook failed: ${await res.text()}`);
  }
}

/** Send a file (e.g. the weekly backup). Telegram bots accept up to 50 MB. */
export async function sendTelegramDocument(chatId: number, file: { name: string; data: Uint8Array; type: string }, caption?: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption);
  form.append('document', new Blob([file.data as BlobPart], { type: file.type }), file.name);
  const res = await fetch(`${TELEGRAM_API}/bot${token}/sendDocument`, { method: 'POST', body: form });
  if (!res.ok) {
    const body = await res.text();
    throw new TelegramSendError(`Telegram sendDocument failed (${res.status}): ${body}`, chatId, res.status === 403);
  }
}
