'use client';

/**
 * Tags of a transaction: for whom / which project (e.g. سپیده، عروسی).
 * Selected tags first (tap to remove), then the most used ones, then a field
 * for a new tag.
 */
import { useMemo, useState } from 'react';
import { Chip, Input } from '@/design-system';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { normalizeTags } from '../utils/transaction-form-logic';

/** Every tag in use, most used first. */
export function useAllTags(): string[] {
  const { transactions } = useData();
  return useMemo(() => {
    const count = new Map<string, number>();
    for (const t of transactions) for (const tag of t.tags ?? []) count.set(tag, (count.get(tag) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [transactions]);
}

export function TagPicker({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const all = useAllTags();
  const [draft, setDraft] = useState('');
  const others = all.filter((t) => !value.includes(t)).slice(0, 12);
  const add = () => {
    const next = normalizeTags([...value, draft]);
    if (next.length !== value.length) onChange(next);
    setDraft('');
  };
  return (
    <div className="space-y-2">
      {(value.length > 0 || others.length > 0) && (
        <div role="group" aria-label="برچسب‌ها" className="flex flex-wrap gap-1.5">
          {value.map((t) => (
            <Chip key={t} pressed onPressedChange={() => onChange(value.filter((x) => x !== t))}>
              #{t} ×
            </Chip>
          ))}
          {others.map((t) => (
            <Chip key={t} pressed={false} onPressedChange={() => onChange([...value, t])}>
              #{t}
            </Chip>
          ))}
        </div>
      )}
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={() => draft.trim() && add()}
        placeholder="برچسب تازه، مثلاً سفر شمال"
        maxLength={30}
        aria-label="برچسب تازه"
      />
    </div>
  );
}
