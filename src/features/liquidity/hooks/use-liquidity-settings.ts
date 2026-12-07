'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/shared/lib/supabase/client';
import { useAuth } from '@/features/portfolio/PortfolioProvider';
import { DEFAULT_LIQUIDITY_SETTINGS, type LiquiditySettings } from '../utils/liquidity-check';

const LOCAL_KEY = 'kharjook:liquidity-settings:v1';

/** What is stored: wallets and the budget have no default until the user sets them. */
export type StoredLiquiditySettings = Partial<LiquiditySettings>;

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
  const [ready, setReady] = useState(false);
  const latest = useRef<StoredLiquiditySettings>({});

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void supabase
      .from('user_preferences')
      .select('liquidity_settings')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        let next: StoredLiquiditySettings = {};
        const remote = !error && data ? clean(data.liquidity_settings) : {};
        if (Object.keys(remote).length > 0) {
          next = remote;
        } else {
          // Nothing saved yet (or no table): use what this device had, and move it to the account.
          try {
            const local = window.localStorage.getItem(LOCAL_KEY);
            if (local) next = clean(JSON.parse(local));
          } catch {
            // keep empty
          }
          if (!error && Object.keys(next).length > 0) {
            void supabase
              .from('user_preferences')
              .upsert({ user_id: user.id, liquidity_settings: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
              .then(() => undefined);
          }
        }
        latest.current = next;
        setStored(next);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const update = useCallback(
    (patch: StoredLiquiditySettings) => {
      const next = { ...latest.current, ...patch };
      latest.current = next;
      setStored(next);
      try {
        window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
      } catch {
        // storage blocked
      }
      if (!user) return;
      // Supabase queries are lazy: they only run when then-ed.
      void supabase
        .from('user_preferences')
        .upsert({ user_id: user.id, liquidity_settings: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
        .then(({ error }) => {
          if (error) console.warn('liquidity settings not synced (saved on this device)', error.message);
        });
    },
    [user]
  );

  const settings = useMemo(() => ({ ...DEFAULT_LIQUIDITY_SETTINGS, ...stored }), [stored]);
  return { stored, settings, update, ready };
}
