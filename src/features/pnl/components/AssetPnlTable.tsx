'use client';

import { Amount, Delta } from '@/design-system';
import { pnlPercent, type AssetPnl, type PnlPart } from '@/features/reports/utils/asset-pnl';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { toPersianDigits } from '@/shared/utils/format-display-number';
import { VIEW_LABEL } from '../utils/pnl-summary';

/** Profit of one asset in every range at once: now, this year, from the start; Toman and USD. */
export function AssetPnlTable({ pnl, firstDate, today }: { pnl: AssetPnl; firstDate: string | null; today: string }) {
  const year = today.slice(0, 4);
  const from = (d: string | null) => (d ? `از ${dayLabel(d)}${d.startsWith(year) ? '' : ` ${toPersianDigits(d.slice(0, 4))}`}` : null);
  const holding = pnl.holdings > 0;
  const priced = pnl.active.available;

  const rows: { label: string; note: string | null; warn?: boolean; value: PnlPart | null; base: PnlPart }[] = [
    {
      label: VIEW_LABEL.active,
      note: !holding ? 'الان نداری' : priced ? from(pnl.active.since) : 'قیمت ندارد',
      warn: holding && !priced,
      value: holding && priced ? pnl.active.value : null,
      base: pnl.active.cost,
    },
    {
      label: VIEW_LABEL.year,
      note: pnl.year.partial ? 'قیمت کامل نیست' : 'از ۱ فروردین',
      warn: pnl.year.partial,
      value: pnl.year.value,
      base: pnl.year.base,
    },
    { label: VIEW_LABEL.allTime, note: priced ? from(firstDate) : 'قیمت ندارد', warn: !priced, value: priced ? pnl.allTime.value : null, base: pnl.allTime.invested },
  ];

  return (
    <section aria-label="سود و زیان" className="rounded-card bg-panel px-4 py-1">
      <table className="w-full">
        <thead>
          <tr className="text-caption text-fg-subtle">
            <th scope="col" className="py-2.5 text-start font-medium">
              سود و زیان
            </th>
            <th scope="col" className="w-24 text-end font-normal">
              تومان
            </th>
            <th scope="col" className="w-24 text-end font-normal">
              دلار
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line">
              <th scope="row" className="py-3 text-start font-normal">
                <span className="block text-callout font-semibold text-fg">{r.label}</span>
                <span className={r.warn ? 'text-caption text-warning-ink' : 'text-caption text-fg-subtle'}>{r.note}</span>
              </th>
              {(['TOMAN', 'USD'] as const).map((unit) => {
                const percent = r.value ? pnlPercent(r.value, r.base, unit) : null;
                return (
                  <td key={unit} className="py-3 text-end">
                    {r.value ? (
                      <span className="flex flex-col items-end gap-0.5">
                        {unit === 'TOMAN' ? (
                          <Amount value={r.value.toman} size="md" short signed tone="auto" />
                        ) : (
                          <Amount value={r.value.usd} currency="USD" fractionDigits={0} size="md" signed tone="auto" hideUnit />
                        )}
                        {percent !== null && <Delta value={percent} />}
                      </span>
                    ) : (
                      <span className="text-fg-subtle">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
