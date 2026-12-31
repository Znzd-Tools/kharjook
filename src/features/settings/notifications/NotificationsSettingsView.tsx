'use client';

/**
 * Settings → اعلان‌ها. Two parts:
 *  1. Channels: Telegram (connect / disconnect) and this device (app push).
 *  2. Notifications: one clean row each; tap → a sheet with two switches.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Avatar,
  Banner,
  Button,
  Disclosure,
  List,
  ListRow,
  Section,
  Sheet,
  Skeleton,
  Switch,
  Text,
  TopBar,
  toast,
  useConfirm,
} from '@/design-system';
import { AlertTriangle, Bell, CalendarDays, FileText, Percent, TrendingUp } from '@/design-system/icons';
import { useSafeBack } from '@/shared/hooks/use-safe-back';
import { NOTIF_DEFAULTS, type NotifChannel, type NotifKey } from '@/features/notifications/utils/notification-prefs';
import { useDevicePush } from './use-device-push';

type Matrix = Record<NotifKey, Record<NotifChannel, boolean>>;
interface Data {
  channels: Matrix;
  telegram: { connected: boolean; username: string | null };
  push: { configured: boolean };
}

type Tone = 'peach' | 'sky' | 'lemon' | 'lilac' | 'mint' | 'rose';
interface Item {
  key: NotifKey;
  title: string;
  when: string;
  about: string;
  icon: ReactNode;
  tone: Tone;
}

const ITEMS: Item[] = [
  { key: 'payments', title: 'پرداخت‌ها', when: 'هر روزی که لازم باشد، ۱۰:۰۰', about: 'امروز، عقب‌افتاده و ۳ روز بعد، با کسری کیف پول و «قسط آخر». روزهای یادآوری در فرم هر قسط، چک و اشتراک است.', icon: <CalendarDays />, tone: 'sky' },
  { key: 'spend_anomaly', title: 'خرج غیرعادی', when: 'حداکثر هفته‌ای یک بار برای هر دسته', about: 'خرج ۷ روز گذشتهٔ یک دسته، دست‌کم ۲ برابر هفتهٔ معمولش.', icon: <AlertTriangle />, tone: 'rose' },
  { key: 'cap_alert', title: 'سقف دسته‌ها', when: 'در ۸۰٪ و ۱۰۰٪ سقف', about: 'وقتی خرج ماه یک دسته به سقفش نزدیک شود یا رد شود.', icon: <Percent />, tone: 'peach' },
  { key: 'backup', title: 'پشتیبان هفتگی', when: 'جمعه ۱۰:۰۰', about: 'فایل کامل داده‌هایت در تلگرام.', icon: <FileText />, tone: 'mint' },
  { key: 'monthly_review', title: 'گزارش ماه', when: 'اول هر ماه ۱۰:۰۰', about: 'ثروت و خرج ماه قبل به دلار، فقط در اپ.', icon: <TrendingUp />, tone: 'lilac' },
];

function summary(m: Record<NotifChannel, boolean>): string {
  if (m.telegram && m.push) return 'تلگرام و اپ';
  if (m.telegram) return 'تلگرام';
  return m.push ? 'اپ' : 'خاموش';
}

export function NotificationsSettingsView() {
  const goBack = useSafeBack('/settings');
  const confirm = useConfirm();
  const device = useDevicePush();
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [tgBusy, setTgBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/notifications/channels').catch(() => null);
    if (res?.ok) setData((await res.json()) as Data);
  }, []);
  useEffect(() => {
    let alive = true;
    void fetch('/api/notifications/channels')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Data | null) => alive && j && setData(j))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const save = async (body: { channels?: Partial<Record<NotifKey, Partial<Record<NotifChannel, boolean>>>> }, optimistic: Data) => {
    const prev = data;
    setData(optimistic);
    const res = await fetch('/api/notifications/channels', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (!res?.ok) {
      setData(prev);
      toast.error('ذخیره انجام نشد');
    }
  };

  const setChannel = (key: NotifKey, ch: NotifChannel, on: boolean) =>
    data && void save({ channels: { [key]: { [ch]: on } } }, { ...data, channels: { ...data.channels, [key]: { ...data.channels[key], [ch]: on } } });

  const connectTelegram = async () => {
    setTgBusy(true);
    try {
      const res = await fetch('/api/telegram/link', { method: 'POST' });
      const json = (await res.json()) as { linkUrl?: string; error?: string };
      if (!res.ok || !json.linkUrl) throw new Error(json.error ?? 'ساخت لینک انجام نشد');
      window.open(json.linkUrl, '_blank', 'noopener,noreferrer');
      toast.success('در تلگرام «Start» را بزن، بعد به اینجا برگرد.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTgBusy(false);
    }
  };
  const disconnectTelegram = async () => {
    if (!(await confirm({ title: 'اتصال تلگرام قطع شود؟', description: 'دیگر هیچ اعلانی در تلگرام نمی‌آید.', confirmLabel: 'قطع اتصال', tone: 'danger' }))) return;
    setTgBusy(true);
    const res = await fetch('/api/telegram/connection', { method: 'POST' }).catch(() => null);
    setTgBusy(false);
    if (!res?.ok) return toast.error('قطع اتصال انجام نشد');
    toast.show('اتصال تلگرام قطع شد');
    void load();
  };

  return (
    <div className="min-h-full bg-canvas pb-10">
      <TopBar onBack={() => goBack()} title="اعلان‌ها" />
      <div className="space-y-6 px-(--ds-gutter)">
        <Section title="کانال‌ها">
          {!data ? (
            <Skeleton className="h-32 rounded-card" />
          ) : (
            <List>
              <ListRow
                chevron={false}
                leading={<Avatar tone="sky" fallback={<Bell />} />}
                title="تلگرام"
                subtitle={data.telegram.connected ? `وصل${data.telegram.username ? ` · @${data.telegram.username}` : ''}` : 'وصل نیست'}
                trailing={
                  data.telegram.connected ? (
                    <Button size="sm" variant="ghost" loading={tgBusy} onClick={() => void disconnectTelegram()}>
                      قطع
                    </Button>
                  ) : (
                    <Button size="sm" variant="soft" loading={tgBusy} onClick={() => void connectTelegram()}>
                      اتصال
                    </Button>
                  )
                }
              />
              <ListRow
                chevron={false}
                leading={<Avatar tone="lilac" fallback={<Bell />} />}
                title="اپ روی این دستگاه"
                subtitle={
                  !device.available
                    ? 'روی سرور تنظیم نشده'
                    : device.state === 'unsupported'
                      ? 'این مرورگر پشتیبانی نمی‌کند (iPhone: اول به صفحه اصلی اضافه کن)'
                      : device.state === 'on'
                        ? `روشن${device.service ? ` · ${device.service}` : ''}`
                        : 'خاموش'
                }
                trailing={
                  device.available && device.state !== 'unsupported' ? (
                    <Switch
                      aria-label="اعلان اپ روی این دستگاه"
                      checked={device.state === 'on'}
                      disabled={device.state === 'loading' || device.busy}
                      onCheckedChange={(on) => void device.toggle(on)}
                    />
                  ) : undefined
                }
              />
            </List>
          )}
          {device.state === 'on' && (
            <Disclosure title="آزمایش و عیب‌یابی اعلان اپ" className="mt-2">
              <div className="space-y-3">
                <Text variant="caption" tone="subtle" className="block">
                  اجازه مرورگر: {device.perm === 'granted' ? 'داده شده' : device.perm === 'denied' ? 'بسته (از تنظیمات مرورگر باز کن)' : 'پرسیده نشده'}
                </Text>
                <Button size="sm" variant="soft" loading={device.busy} onClick={() => void device.sendTest()}>
                  ارسال اعلان آزمایشی
                </Button>
                {device.test &&
                  (device.test.ok ? (
                    <Banner tone="info" title={`سرور اعلان را به ${device.test.service} داد ✓ · ${device.test.at}`}>
                      اگر نرسید، مسیر {device.test.service} تا گوشی بسته است (در ایران برای گوگل معمولاً VPN لازم است).
                    </Banner>
                  ) : (
                    <Banner tone="warning" title="اعلان آزمایشی ارسال نشد">
                      {device.failHint(device.test)}
                    </Banner>
                  ))}
              </div>
            </Disclosure>
          )}
        </Section>

        {data && (
          <Section title="چه خبری بدهم؟">
            <List>
              {ITEMS.map((it) => {
                const s = summary(data.channels[it.key]);
                return (
                  <ListRow
                    key={it.key}
                    onClick={() => setOpen(it)}
                    leading={<Avatar tone={it.tone} fallback={it.icon} />}
                    title={it.title}
                    subtitle={it.when}
                    trailing={<span className={s === 'خاموش' ? 'text-caption text-fg-subtle' : 'text-caption font-semibold text-accent-ink'}>{s}</span>}
                  />
                );
              })}
            </List>
          </Section>
        )}
      </div>

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)} title={open?.title ?? ''}>
        {open && data && (
          <div className="space-y-4">
            <Text variant="callout" tone="muted" className="block">
              {open.about}
            </Text>
            <div className="space-y-3 rounded-card bg-sunken p-4">
              {NOTIF_DEFAULTS[open.key].telegram !== undefined && (
                <Switch
                  label="تلگرام"
                  description={data.telegram.connected ? undefined : 'تلگرام وصل نیست؛ از «کانال‌ها» وصلش کن.'}
                  checked={data.channels[open.key].telegram}
                  onCheckedChange={(on) => setChannel(open.key, 'telegram', on)}
                />
              )}
              {NOTIF_DEFAULTS[open.key].push !== undefined && (
                <Switch
                  label="اپ"
                  description={device.state === 'on' ? undefined : 'روی دستگاه‌هایی می‌آید که «اپ روی این دستگاه» در آن‌ها روشن است.'}
                  checked={data.channels[open.key].push}
                  onCheckedChange={(on) => setChannel(open.key, 'push', on)}
                />
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
