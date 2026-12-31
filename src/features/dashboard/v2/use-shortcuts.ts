'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/design-system';
import { useAuth } from '@/features/portfolio/PortfolioProvider';
import { supabase } from '@/shared/lib/supabase/client';
import { normalizeShortcuts, type ShortcutKey } from './shortcuts';

const readLayout = (userId: string) =>
  supabase.from('user_preferences').select('dashboard_layout').eq('user_id', userId).maybeSingle();

/**
 * Home shortcuts, saved in `user_preferences.dashboard_layout.shortcuts`
 * (synced across devices). `null` until loaded.
 */
export function useShortcuts() {
  const { user } = useAuth();
  const userId = user?.id;
  const [keys, setKeys] = useState<ShortcutKey[] | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void readLayout(userId).then(({ data }) => {
      if (!cancelled) setKeys(normalizeShortcuts(data?.dashboard_layout?.shortcuts));
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    async (next: ShortcutKey[]) => {
      if (!userId) return;
      const before = keys;
      setKeys(next);
      // Read first: the other fields of the layout must stay as they are.
      const { data, error: readError } = await readLayout(userId);
      const { error } = readError
        ? { error: readError }
        : await supabase
            .from('user_preferences')
            .upsert(
              { user_id: userId, dashboard_layout: { ...data?.dashboard_layout, shortcuts: next }, updated_at: new Date().toISOString() },
              { onConflict: 'user_id' }
            );
      if (error) {
        setKeys(before);
        toast.error('میان‌برها ذخیره نشد');
      }
    },
    [userId, keys]
  );

  return { keys, save };
}
