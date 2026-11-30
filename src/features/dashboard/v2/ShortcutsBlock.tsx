'use client';

/**
 * Home shortcuts: one tap to screens that are 2–4 taps deep. The user picks
 * up to 8 (saved with the Home layout, synced across devices). A tile can
 * carry a count (e.g. assets with no place).
 */
import { useState } from 'react';
import Link from 'next/link';
import { Avatar, Button, Checkbox, Section, Sheet, Text } from '@/design-system';
import {
  Archive,
  BarChart3,
  Bell,
  CalendarDays,
  CircleDollarSign,
  Clock,
  CreditCard,
  Banknote,
  Landmark,
  LayoutGrid,
  Percent,
  PieChart,
  RefreshCw,
  Target,
  TrendingUp,
  Users,
} from '@/design-system/icons';
import { MAX_SHORTCUTS, SHORTCUTS, type ShortcutKey } from './shortcuts';

type Tone = 'lemon' | 'mint' | 'sky' | 'peach' | 'rose' | 'lilac';
const LOOK: Record<ShortcutKey, { icon: React.ReactNode; tone: Tone }> = {
  places: { icon: <Landmark />, tone: 'mint' },
  goals: { icon: <Target />, tone: 'lilac' },
  sell: { icon: <TrendingUp />, tone: 'peach' },
  calendar: { icon: <CalendarDays />, tone: 'sky' },
  debts: { icon: <CreditCard />, tone: 'rose' },
  persons: { icon: <Users />, tone: 'peach' },
  cashflow: { icon: <PieChart />, tone: 'lemon' },
  plan: { icon: <BarChart3 />, tone: 'lilac' },
  prices: { icon: <TrendingUp />, tone: 'mint' },
  deadlines: { icon: <Clock />, tone: 'sky' },
  budget: { icon: <Banknote />, tone: 'lemon' },
  pnl: { icon: <Percent />, tone: 'mint' },
  convert: { icon: <RefreshCw />, tone: 'peach' },
  archive: { icon: <Archive />, tone: 'lilac' },
  rates: { icon: <CircleDollarSign />, tone: 'lemon' },
  categories: { icon: <LayoutGrid />, tone: 'rose' },
  notifications: { icon: <Bell />, tone: 'sky' },
};

export function ShortcutsBlock({
  keys,
  badges,
  onChange,
}: {
  keys: ShortcutKey[];
  /** Count shown on a tile (only when > 0). */
  badges: Partial<Record<ShortcutKey, number>>;
  onChange: (keys: ShortcutKey[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ShortcutKey[]>(keys);
  const items = keys.map((k) => SHORTCUTS.find((s) => s.key === k)!).filter(Boolean);

  const edit = () => {
    setDraft(keys);
    setOpen(true);
  };
  const toggle = (k: ShortcutKey, on: boolean) =>
    setDraft((d) => (on ? (d.length >= MAX_SHORTCUTS ? d : [...d, k]) : d.filter((x) => x !== k)));

  return (
    <Section
      title="میانبرها"
      action={
        <Button variant="link" size="sm" onClick={edit}>
          ویرایش
        </Button>
      }
    >
      {items.length === 0 ? (
        <button type="button" onClick={edit} className="ds-focus w-full rounded-card border border-dashed border-line px-4 py-3 text-caption text-fg-subtle">
          میانبری انتخاب نشده؛ بزن تا انتخاب کنی.
        </button>
      ) : (
        <nav aria-label="میانبرها" className="grid grid-cols-4 gap-2">
          {items.map((s) => {
            const n = badges[s.key] ?? 0;
            return (
              <Link
                key={s.key}
                href={s.href}
                aria-label={n > 0 ? `${s.label} (${n.toLocaleString('fa-IR')})` : s.label}
                className="ds-focus relative flex flex-col items-center gap-1.5 rounded-card bg-panel px-1 py-3 text-center hover:bg-hover"
              >
                <Avatar size="md" tone={LOOK[s.key].tone} fallback={LOOK[s.key].icon} />
                <span className="line-clamp-2 text-micro leading-tight text-fg">{s.label}</span>
                {n > 0 && (
                  <span aria-hidden className="absolute end-2 top-2 min-w-5 rounded-full bg-negative px-1.5 text-center text-micro font-semibold text-fg-on-accent tabular">
                    {n.toLocaleString('fa-IR')}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="انتخاب میانبرها"
        description={`حداکثر ${MAX_SHORTCUTS.toLocaleString('fa-IR')} میانبر. ترتیب = ترتیب انتخاب.`}
        footer={
          <Button
            size="lg"
            fullWidth
            onClick={() => {
              onChange(draft);
              setOpen(false);
            }}
          >
            ذخیره
          </Button>
        }
      >
        <div role="group" aria-label="میانبرها" className="space-y-1">
          {SHORTCUTS.map((s) => {
            const at = draft.indexOf(s.key);
            return (
              <Checkbox
                key={s.key}
                label={at >= 0 ? `${(at + 1).toLocaleString('fa-IR')}. ${s.label}` : s.label}
                checked={at >= 0}
                disabled={at < 0 && draft.length >= MAX_SHORTCUTS}
                onCheckedChange={(c) => toggle(s.key, c)}
              />
            );
          })}
        </div>
        <Text variant="caption" tone="subtle" className="mt-3 block">
          {draft.length.toLocaleString('fa-IR')} از {MAX_SHORTCUTS.toLocaleString('fa-IR')} انتخاب شده.
        </Text>
      </Sheet>
    </Section>
  );
}
