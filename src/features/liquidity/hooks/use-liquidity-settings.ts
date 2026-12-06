'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_LIQUIDITY_SETTINGS, type LiquiditySettings } from '../utils/liquidity-check';

const KEY = 'kharjook:liquidity-settings:v1';

/** What is stored on this device: wallets and the budget have no default until the user sets them. */
export type StoredLiquiditySettings = Partial<LiquiditySettings>;

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
};
const readRaw = () => {
  try {
    return window.localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};

/** The only data of the liquidity check. Kept in localStorage; everything else is read from the book. */
export function useLiquiditySettings() {
  // The raw string is the snapshot (a stable primitive); the server snapshot is
  // `null`, so the first client render matches the server and `ready` is false.
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const ready = raw !== null;

  const stored = useMemo<StoredLiquiditySettings>(() => {
    if (!raw) return {};
    try {
      return JSON.parse(raw) as StoredLiquiditySettings;
    } catch {
      return {};
    }
  }, [raw]);

  const update = useCallback((patch: StoredLiquiditySettings) => {
    let current: StoredLiquiditySettings = {};
    try {
      current = JSON.parse(readRaw() || '{}') as StoredLiquiditySettings;
    } catch {
      // broken value: start over
    }
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...current, ...patch }));
    } catch {
      // storage blocked: the setting is lost on reload
    }
    listeners.forEach((l) => l());
  }, []);

  const settings = useMemo(() => ({ ...DEFAULT_LIQUIDITY_SETTINGS, ...stored }), [stored]);
  return { stored, settings, update, ready };
}
