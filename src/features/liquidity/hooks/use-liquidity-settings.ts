'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { planSchema, type Plan } from '../utils/forecast';
import { parseJalaali } from '@/shared/utils/jalali';
import { toast } from '@/design-system';
import { supabase } from '@/shared/lib/supabase/client';
import { useAuth } from '@/features/portfolio/PortfolioProvider';
import { DEFAULT_LIQUIDITY_SETTINGS, type LiquiditySettings } from '../utils/liquidity-check';

const LOCAL_KEY = 'kharjook:liquidity-settings:v1';

/** What is stored: wallets and the budget have no default until the user sets them. */
export type StoredLiquiditySettings = Partial<LiquiditySettings> & {
  plans?: Plan[];
  potDates?: Record<string, string>;
  inflation?: number | null;
};

// One preference JSON per account. A slow first write must never land after
// a newer edit (e.g. adding a plan and immediately skipping its first date).
const writes = new Map<string, Promise<void>>();
const updates = new Set<(id: string, value: StoredLiquiditySettings) => void>();

function persist(id: string, next: StoredLiquiditySettings) {
  const task = (writes.get(id) ?? Promise.resolve())
    .then(async () => {
      const { error } = await supabase
        .from('user_preferences')
        .upsert(
          { user_id: id, liquidity_settings: next, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        );
      if (error) throw error;
    })
    .catch(() => toast.warning('تنظیمات با حساب همگام نشد. اتصال را بررسی کن.'))
    .then(() => {
      if (writes.get(id) === task) writes.delete(id);
    });
  writes.set(id, task);
}

const NUMBER_KEYS = ['fundingDay', 'chequeLeadDays', 'salaryLagDays', 'dailyBudget14d', 'bufferPercent'] as const;
const ID_KEYS = ['installmentsWalletId', 'dailyWalletId'] as const;

/** Keep only known keys with the right type: a broken value never breaks the page. */
function clean(raw: unknown): StoredLiquiditySettings {
  const out: StoredLiquiditySettings = {};
  if (!raw || typeof raw !== 'object') return out;
  const o = raw as Record<string, unknown>;
  for (const k of ID_KEYS) if (typeof o[k] === 'string' && o[k]) out[k] = o[k] as string;
  for (const k of NUMBER_KEYS) if (typeof o[k] === 'number' && Number.isFinite(o[k])) out[k] = o[k] as number;
  if (typeof o.cashedOutPeriodStart === 'string' && /^\d{4}\/\d{2}\/\d{2}$/.test(o.cashedOutPeriodStart)) {
    out.cashedOutPeriodStart = o.cashedOutPeriodStart;
  }
  if (
    out.salaryLagDays != null &&
    (!Number.isInteger(out.salaryLagDays) || out.salaryLagDays < 0 || out.salaryLagDays > 30)
  )
    delete out.salaryLagDays;
  if (Array.isArray(o.plans))
    out.plans = o.plans.flatMap((p) => {
      const parsed = planSchema.safeParse(p);
      return parsed.success ? [parsed.data] : [];
    });
  if (o.potDates && typeof o.potDates === 'object') {
    out.potDates = Object.fromEntries(
      Object.entries(o.potDates).filter(([, d]) => typeof d === 'string' && parseJalaali(d))
    );
  }
  if (typeof o.inflation === 'number' && Number.isFinite(o.inflation) && o.inflation > -100)
    out.inflation = o.inflation;
  // A 14-day budget under 100 thousand Toman is a typing slip (an old version saved the first digit): drop it.
  if (out.dailyBudget14d != null && out.dailyBudget14d < 100_000) delete out.dailyBudget14d;
  return out;
}

/**
 * The only data of the liquidity check. Saved in `user_preferences`
 * (synced across devices) and copied on this device, which is the fallback
 * while the table is unreachable.
 */
export function useLiquiditySettings() {
  const { user } = useAuth();
  const [stored, setStored] = useState<StoredLiquiditySettings>({});
  const [loadedId, setLoadedId] = useState<string>();
  const ready = !!user && user.id === loadedId;
  const id = user?.id;
  const latest = useRef<StoredLiquiditySettings>({});

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let changed = false;
    const receive = (account: string, value: StoredLiquiditySettings) => {
      if (id !== account) return;
      changed = true;
      latest.current = value;
      setStored(value);
      setLoadedId(id);
    };
    updates.add(receive);
    void (async () => {
      await writes.get(id);
      if (cancelled || changed) return;
      const { data, error } = await supabase
        .from('user_preferences')
        .select('liquidity_settings')
        .eq('user_id', id)
        .maybeSingle();
      if (cancelled || changed) return;
      let next = clean(data?.liquidity_settings);
      try {
        const key = LOCAL_KEY + ':' + id;
        if (error) next = clean(JSON.parse(window.localStorage.getItem(key) ?? '{}'));
        else window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // The in-memory copy still works when browser storage is disabled.
      }
      if (error) toast.warning('تنظیمات حساب در دسترس نیست. فقط نسخه این دستگاه نمایش داده می‌شود.');
      receive(id, next);
    })();
    return () => {
      cancelled = true;
      updates.delete(receive);
    };
  }, [id]);

  const update = useCallback(
    (patch: StoredLiquiditySettings) => {
      if (!id || !ready) return;
      const next = { ...latest.current, ...patch };
      updates.forEach((receive) => receive(id, next));
      try {
        window.localStorage.setItem(LOCAL_KEY + ':' + id, JSON.stringify(next));
      } catch {
        // Storage blocked.
      }
      persist(id, next);
    },
    [id, ready]
  );

  const settings = useMemo(() => ({ ...DEFAULT_LIQUIDITY_SETTINGS, ...stored }), [stored]);
  return { stored, settings, update, ready };
}
