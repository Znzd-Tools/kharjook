'use client';

import { Badge, IconButton, ProgressBar } from '@/design-system';
import { Trash2 } from '@/design-system/icons';
import { formatCurrent, formatTargetValue, isReached, isStopLoss, progressOf, SELL_KIND_LABEL, type Market, type SellTarget } from '../utils/sell-targets';

/** One dollar sell target / stop loss: rule, value now, status, progress. */
export function SellTargetCard({ target: t, market, onDelete }: { target: SellTarget; market: Market; onDelete: () => void }) {
  const reached = isReached(t.kind, Number(t.value), market);
  const stop = isStopLoss(t.kind);
  const prog = progressOf(t.kind, Number(t.value), market);
  return (
    <li className="space-y-2 rounded-card bg-panel p-3">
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
          <IconButton size="sm" variant="ghost" aria-label="حذف هدف" icon={<Trash2 />} onClick={onDelete} />
        </span>
      </div>
      {prog != null && <ProgressBar value={prog * 100} tone={stop ? 'negative' : reached ? 'positive' : 'accent'} size="sm" />}
    </li>
  );
}
