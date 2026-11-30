'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/shared/lib/supabase/client';
import type { SellTarget } from '../utils/sell-targets';

/** All sell targets of the user (small table), with a reload. */
export function useSellTargets() {
  const [targets, setTargets] = useState<SellTarget[]>([]);
  const [loaded, setLoaded] = useState(false);
  const fetchAll = useCallback(() => supabase.from('asset_sell_targets').select('*').order('created_at'), []);
  const reload = useCallback(async () => {
    const { data } = await fetchAll();
    setTargets((data ?? []) as SellTarget[]);
    setLoaded(true);
  }, [fetchAll]);
  useEffect(() => {
    let live = true;
    void fetchAll().then(({ data }) => {
      if (!live) return;
      setTargets((data ?? []) as SellTarget[]);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [fetchAll]);
  return { targets, loaded, reload };
}
