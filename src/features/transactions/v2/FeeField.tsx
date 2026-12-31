'use client';

import { AmountField, Chip, ChipGroup, Field } from '@/design-system';

/** '' = no fee, 'other' = typed amount, else the amount itself. */
export interface FeeChoice {
  pick: string;
  other: string;
}
export const NO_FEE: FeeChoice = { pick: '', other: '' };
/** Fee in Toman; 0 = none, null = «مبلغ دیگر» is chosen but empty. */
export const feeAmountOf = (fee: FeeChoice): number | null => (fee.pick === 'other' ? Number(fee.other) || null : Number(fee.pick) || 0);

/** Bank fee in one tap: none, a usual amount, or another amount. */
export function FeeField({
  value,
  onChange,
  suggestions,
  walletName,
}: {
  value: FeeChoice;
  onChange: (fee: FeeChoice) => void;
  suggestions: number[];
  walletName: string;
}) {
  return (
    <Field label="کارمزد" labelEnd={value.pick ? `از ${walletName}` : undefined}>
      <div className="space-y-2">
        <ChipGroup aria-label="کارمزد" value={[value.pick || 'none']} onValueChange={([v]) => v && onChange({ ...value, pick: v === 'none' ? '' : v })}>
          <Chip value="none">ندارد</Chip>
          {suggestions.map((n) => (
            <Chip key={n} value={String(n)}>
              {n.toLocaleString('fa-IR')}
            </Chip>
          ))}
          <Chip value="other">مبلغ دیگر</Chip>
        </ChipGroup>
        {value.pick === 'other' && <AmountField aria-label="مبلغ کارمزد" value={value.other} onValueChange={(other) => onChange({ pick: 'other', other })} autoFocus />}
      </div>
    </Field>
  );
}
