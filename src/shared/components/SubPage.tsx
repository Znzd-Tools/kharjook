'use client';

import type { ReactNode } from 'react';
import { TopBar } from '@/design-system';
import { useSafeBack } from '@/shared/hooks/use-safe-back';

/** A pushed page (no tab bar) with a title and a back button. */
export function SubPage({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  const goBack = useSafeBack(back);
  return (
    <div className="min-h-full bg-canvas">
      <TopBar onBack={goBack} title={title} />
      {children}
    </div>
  );
}
