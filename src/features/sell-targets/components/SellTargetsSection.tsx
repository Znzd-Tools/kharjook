'use client';

/**
 * Asset page: dollar sell targets and stop losses. A target warns once
 * (Telegram / app) when reached; the jobs run at 10:00 and 23:00 Tehran.
 */
import { useMemo, useState } from 'react';
import { AmountField, Badge, Button, Field, IconButton, Input, ProgressBar, Section, SegmentedControl, Sheet, Text, toast, useConfirm } from '@/design-system';
import { Plus, Target, Trash2 } from '@/design-system/icons';
import { supabase } from '@/shared/lib/supabase/client';
import { useAuth } from '@/features/portfolio/PortfolioProvider';
import type { Asset } from '@/shared/types/domain';
import type { AssetPnl } from '@/features/reports/utils/asset-pnl';
import { useSellTargets } from '../hooks/use-sell-targets';
import {
  activeProfitPctUsd,
  formatCurrent,
  formatTargetValue,
  isReached,
  isStopLoss,
  progressOf,
  SELL_KIND_LABEL,
  type SellTargetKind,
} from '../utils/sell-targets';

export function SellTargetsSection({ asset, pnl }: { asset: Asset; pnl: AssetPnl | null }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const { targets, reload } = useSellTargets();
  const mine = targets.filter((t) => t.asset_id === asset.id);
  const market = useMemo(
    () => ({
      priceUsd: Number(asset.price_usd) > 0 ? Number(asset.price_usd) : null,
      profitPctUsd: pnl ? activeProfitPctUsd(pnl.active) : null,
    }),
    [asset.price_usd, pnl]
  );

  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'sell' | 'stop'>('sell');
  const [by, setBy] = useState<'price' | 'pct'>('pct');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const kind: SellTargetKind = side === 'sell' ? (by === 'price' ? 'price_above' : 'profit_pct') : by === 'price' ? 'price_below' : 'loss_pct';

  const save = async () => {
    const v = Number(value);
    if (!user || !(v > 0)) return toast.error('مقدار را وارد کن');
    setBusy(true);
    const { error } = await supabase.from('asset_sell_targets').insert({ user_id: user.id, asset_id: asset.id, kind, value: v, note: note.trim() || null });
    setBusy(false);
    if (error) return toast.error('ذخیره نشد');
    await reload();
    setOpen(false);
    setValue('');
    setNote('');
    toast.success('هدف ثبت شد');
  };

  const remove = async (id: string) => {
    if (!(await confirm({ title: 'این هدف حذف شود؟', confirmLabel: 'حذف', tone: 'danger' }))) return;
    const { error } = await supabase.from('asset_sell_targets').delete().eq('id', id);
    if (error) return toast.error('حذف نشد');
    await reload();
  };

  return (
    <Section
      title="هدف فروش (دلاری)"
      description="وقتی قیمت یا سود دلاری به هدف برسد، در تلگرام و اپ خبرت می‌کنیم."
      action={
        <Button size="sm" variant="link" startIcon={<Plus />} onClick={() => setOpen(true)}>
          هدف جدید
        </Button>
      }
    >
      {mine.length === 0 ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="ds-focus flex w-full items-center gap-3 rounded-card border border-dashed border-line px-4 py-3 text-start text-caption text-fg-subtle hover:bg-hover"
        >
          <Target className="size-5 shrink-0" />
          مثلاً «وقتی سود دلاری ۲۰٪ شد خبرم کن» یا یک حد ضرر.
        </button>
      ) : (
        <ul className="space-y-2">
          {mine.map((t) => {
            const reached = isReached(t.kind, Number(t.value), market);
            const stop = isStopLoss(t.kind);
            const prog = progressOf(t.kind, Number(t.value), market);
            return (
              <li key={t.id} className="space-y-2 rounded-card bg-panel p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-callout text-fg">
                      {SELL_KIND_LABEL[t.kind]} <span className="font-semibold tabular">{formatTargetValue(t.kind, Number(t.value))}</span>
                    </p>
                    <p className="text-caption text-fg-subtle">
                      الان: <span className="tabular" dir="ltr">{formatCurrent(t.kind, market)}</span>
                      {t.note ? ` · ${t.note}` : ''}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1">
                    {reached ? (
                      <Badge tone={stop ? 'negative' : 'positive'}>{stop ? 'به حد ضرر رسید' : 'به هدف رسید'}</Badge>
                    ) : !t.armed ? (
                      <Badge tone="neutral">هشدار داده شد</Badge>
                    ) : (
                      <Badge tone="accent">فعال</Badge>
                    )}
                    <IconButton size="sm" variant="ghost" aria-label="حذف هدف" icon={<Trash2 />} onClick={() => void remove(t.id)} />
                  </span>
                </div>
                {prog != null && <ProgressBar value={prog * 100} tone={stop ? 'negative' : reached ? 'positive' : 'accent'} size="sm" />}
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={`هدف برای ${asset.name}`}
        description="همه‌ی هدف‌ها دلاری هستند. بررسی ساعت ۱۰ و ۲۳ (تهران)."
        footer={
          <Button size="lg" fullWidth loading={busy} onClick={() => void save()}>
            ثبت هدف
          </Button>
        }
      >
        <div className="space-y-4">
          <Field label="نوع">
            <SegmentedControl
              aria-label="نوع هدف"
              value={side}
              onValueChange={setSide}
              options={[
                { value: 'sell', label: 'هدف فروش' },
                { value: 'stop', label: 'حد ضرر' },
              ]}
            />
          </Field>
          <Field label="بر اساس">
            <SegmentedControl
              aria-label="بر اساس"
              value={by}
              onValueChange={setBy}
              options={[
                { value: 'pct', label: side === 'sell' ? 'درصد سود دلاری' : 'درصد زیان دلاری' },
                { value: 'price', label: 'قیمت دلاری' },
              ]}
            />
          </Field>
          <Field
            label={SELL_KIND_LABEL[kind]}
            hint={
              by === 'price'
                ? `قیمت فعلی: ${formatCurrent('price_above', market)}`
                : `سود فعال دلاری فعلی: ${formatCurrent('profit_pct', market)} (از آخرین باری که موجودی صفر شد)`
            }
          >
            <AmountField aria-label="مقدار هدف" value={value} onValueChange={setValue} unitLabel={by === 'price' ? '$' : '٪'} />
          </Field>
          <Field label="یادداشت (اختیاری)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً نصفش را بفروش" maxLength={120} />
          </Field>
          {by === 'pct' && market.profitPctUsd == null && (
            <Text variant="caption" tone="warning">
              برای این دارایی سود دلاری فعال حساب نمی‌شود (قیمت دلاری یا خرید ثبت نیست)؛ هدف قیمتی امن‌تر است.
            </Text>
          )}
        </div>
      </Sheet>
    </Section>
  );
}
