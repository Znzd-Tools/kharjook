/**
 * Notification center: which notification goes to which channel.
 * Stored in notification_settings.channels (jsonb). Missing keys use the
 * defaults below, so old rows and new users work without a migration of data.
 */
export type NotifChannel = 'telegram' | 'push';
export type NotifKey = 'payments' | 'spend_anomaly' | 'cap_alert' | 'backup' | 'monthly_review';

export type NotifChannels = Partial<Record<NotifKey, Partial<Record<NotifChannel, boolean>>>>;

/** Default of each switch. A missing channel = that notification never goes there. */
export const NOTIF_DEFAULTS: Record<NotifKey, Partial<Record<NotifChannel, boolean>>> = {
  /** Overdue, today and the next days. Telegram: one message; app: one push per item. */
  payments: { telegram: true, push: true },
  /** A main expense category this week far above its usual week. */
  spend_anomaly: { telegram: true, push: true },
  /** Category monthly cap reached 80% / 100%. */
  cap_alert: { telegram: true, push: true },
  /** Weekly full backup file (a push cannot carry a file). */
  backup: { telegram: true },
  /** 1st of each Jalali month: last month in dollars. App only. */
  monthly_review: { push: true },
};

export const NOTIF_KEYS = Object.keys(NOTIF_DEFAULTS) as NotifKey[];

export function isOn(channels: unknown, key: NotifKey, channel: NotifChannel): boolean {
  const c = (channels && typeof channels === 'object' ? channels : {}) as NotifChannels;
  const fallback = NOTIF_DEFAULTS[key][channel];
  if (fallback === undefined) return false;
  const v = c[key]?.[channel];
  return typeof v === 'boolean' ? v : fallback;
}

/** Clean user input: only known keys and booleans. */
export function sanitizeChannels(input: unknown): NotifChannels {
  const out: NotifChannels = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of NOTIF_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (!v || typeof v !== 'object') continue;
    const entry: Partial<Record<NotifChannel, boolean>> = {};
    for (const ch of ['telegram', 'push'] as const) {
      const b = (v as Record<string, unknown>)[ch];
      if (typeof b === 'boolean') entry[ch] = b;
    }
    if (Object.keys(entry).length) out[key] = entry;
  }
  return out;
}
