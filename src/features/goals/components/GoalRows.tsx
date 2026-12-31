'use client';

import Link from 'next/link';
import { List, ProgressBar } from '@/design-system';
import type { GoalDriftRow } from '../utils/goal-drift-rows';
import { isGoalMet } from '../utils/goal-progress-display';

const fa = (n: number, digits: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: digits });

/** Goals as short rows: name, now against target, one bar with the target marked. */
export function GoalRows({ rows, showAction = false }: { rows: (GoalDriftRow & { unit?: string })[]; showAction?: boolean }) {
  return (
    <List>
      {rows.map((r) => {
        const met = isGoalMet(r.currentValue, r.targetValue, r.valueKind);
        const over = !met && r.currentValue > r.targetValue;
        const text = (n: number) => (r.valueKind === 'percent' ? `${fa(n, 1)}٪` : fa(n, 4));
        const max = Math.max(r.targetValue, r.currentValue) * 1.15;
        return (
          <li key={r.id}>
            <Link href="/manage/goals" aria-label={`هدف ${r.name}`} className="ds-focus block space-y-2 px-4 py-3 hover:bg-hover active:bg-pressed">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-callout font-medium text-fg">{r.name}</span>
                <span className="shrink-0 text-caption text-fg-subtle tabular">
                  <span className={met ? 'font-semibold text-positive-ink' : over ? 'font-semibold text-warning-ink' : 'font-semibold text-fg'}>{text(r.currentValue)}</span> از{' '}
                  {text(r.targetValue)} {r.valueKind === 'quantity' ? r.unit : ''}
                </span>
              </span>
              <ProgressBar value={r.currentValue} max={max} marker={r.targetValue} tone={met ? 'positive' : over ? 'warning' : 'accent'} />
              {showAction && !met && r.actionSuggestion && <span className="block text-caption text-accent-ink">{r.actionSuggestion}</span>}
            </Link>
          </li>
        );
      })}
    </List>
  );
}
