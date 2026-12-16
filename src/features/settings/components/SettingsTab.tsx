'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar, Button, List, ListRow, Section, SegmentedControl, TopBar, toast, useConfirm } from '@/design-system';
import { Bell, Download, Landmark, Lightbulb, LayoutGrid, Percent, Target, TrendingUp } from '@/design-system/icons';
import { useAuth, useUI } from '@/features/portfolio/PortfolioProvider';
import { latinizeDigits } from '@/shared/utils/latinize-digits';
import { PasskeySettingsSection } from '@/features/settings/components/PasskeySettingsSection';

const LINKS = [
  { href: '/manage/categories', title: 'دسته‌بندی‌ها و سقف هزینه', icon: <LayoutGrid />, tone: 'peach' as const },
  { href: '/manage/goals', title: 'اهداف تخصیص', icon: <Target />, tone: 'lilac' as const },
  { href: '/manage/places', title: 'محل نگهداری دارایی‌ها', icon: <Landmark />, tone: 'mint' as const },
  { href: '/manage/rates', title: 'نرخ ارزها', icon: <Percent />, tone: 'sky' as const },
  { href: '/manage/price-sources', title: 'منابع قیمت', icon: <TrendingUp />, tone: 'lemon' as const },
];

const subscribe = (cb: () => void) => {
  window.addEventListener('kj-theme', cb);
  return () => window.removeEventListener('kj-theme', cb);
};

export function SettingsTab() {
  const theme = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? 'dark', () => 'dark');
  const router = useRouter();
  const confirm = useConfirm();
  const { user, logout } = useAuth();
  const { currencyMode, setCurrencyMode } = useUI();

  if (!user) return null;

  const displayName = user.email ? user.email.split('@')[0] : user.phone ?? '';

  const handleLogout = async () => {
    const ok = await confirm({ title: 'از حساب خارج می‌شوی؟', confirmLabel: 'خروج', tone: 'danger' });
    if (!ok) return;
    await logout();
    router.replace('/login');
  };

  return (
    <div className="min-h-full bg-canvas pb-24">
      <TopBar onBack={() => router.back()} title="تنظیمات" />

      <div className="space-y-6 px-(--ds-gutter) pt-2">
        <div className="flex items-center gap-4 rounded-card bg-panel p-4">
          <Avatar size="lg" tone="lilac" name={displayName} />
          <div className="min-w-0">
            <p className="text-caption text-fg-subtle">حساب</p>
            <p className="truncate text-body font-semibold text-fg" dir="ltr">
              {latinizeDigits(displayName)}
            </p>
          </div>
        </div>

        <Section title="نمایش">
          <SegmentedControl aria-label="رنگ‌بندی برنامه" value={theme}
            options={[{ value: 'dark', label: 'تیره' }, { value: 'light', label: 'روشن' }, { value: 'system', label: 'سیستم' }]}
            onValueChange={(v) => {
              document.documentElement.dataset.theme = v;
              try { localStorage.setItem('kj_theme', v); } catch { toast.warning('تنظیم فقط در این صفحه اعمال شد'); }
              window.dispatchEvent(new Event('kj-theme'));
            }} />

          <div className="flex items-center justify-between gap-4 rounded-card bg-panel p-4">
            <span className="text-callout font-medium text-fg">واحد نمایش مبالغ</span>
            <SegmentedControl
              aria-label="واحد نمایش مبالغ"
              size="sm"
              fullWidth={false}
              value={currencyMode}
              onValueChange={setCurrencyMode}
              options={[
                { value: 'TOMAN', label: 'تومان' },
                { value: 'USD', label: 'دلار' },
              ]}
            />
          </div>
        </Section>

        <Section title="مدیریت">
          <List>
            {LINKS.map((l) => (
              <ListRow
                key={l.href}
                render={<Link href={l.href} />}
                leading={<Avatar size="sm" tone={l.tone} fallback={l.icon} />}
                title={l.title}
                size="sm"
              />
            ))}
          </List>
        </Section>

        <Section title="اعلان‌ها و اتصال‌ها">
          <List>
            <ListRow
              render={<Link href="/settings/notifications" />}
              leading={<Avatar size="sm" tone="mint" fallback={<Bell />} />}
              title="اعلان‌ها و یادآوری‌ها"
              subtitle="تلگرام، اپ، و اینکه چه چیزی خبرت کنیم"
              size="sm"
            />
            <ListRow
              render={<Link href="/settings/mcp" />}
              leading={<Avatar size="sm" tone="lilac" fallback={<Lightbulb />} />}
              title="اتصال به Claude"
              subtitle="Claude دفترت را بخواند و تراکنش ثبت کند"
              size="sm"
            />
          </List>
        </Section>

        <Section title="پشتیبان" description="هر جمعه یک فایل کامل در تلگرامت می‌آید (از «اعلان‌ها» قابل خاموش کردن).">
          <List>
            <ListRow
              render={<a href="/api/backup" download onClick={() => toast.show('فایل پشتیبان آماده می‌شود…')} />}
              leading={<Avatar size="sm" tone="mint" fallback={<Download />} />}
              title="دانلود پشتیبان کامل"
              subtitle="همه‌ی تراکنش‌ها، دارایی‌ها، وام‌ها و تنظیمات · فایل JSON فشرده"
              size="sm"
            />
          </List>
        </Section>

        <PasskeySettingsSection />

        <Button variant="danger" fullWidth size="lg" onClick={handleLogout}>
          خروج از حساب
        </Button>
      </div>
    </div>
  );
}
