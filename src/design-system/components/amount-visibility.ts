'use client';

import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let session: boolean | undefined;
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}
function read() {
  try {
    return session ?? localStorage.getItem('kj_privacy') === '1';
  } catch {
    return session ?? false;
  }
}
export function setPrivacy(value: boolean) {
  try {
    localStorage.setItem('kj_privacy', value ? '1' : '0');
  } catch {
    session = value;
  }
  listeners.forEach((fn) => fn());
}
export function usePrivacy() {
  return useSyncExternalStore(subscribe, read, () => false);
}
