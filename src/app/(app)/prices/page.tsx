import { Suspense } from 'react';
import { DailyPricesView } from '@/features/prices/components/DailyPricesView';
import { SubPage } from '@/shared/components/SubPage';

export default function PricesPage() {
  return (
    <SubPage title="قیمت‌ها" back="/assets">
      <Suspense fallback={null}>
        <DailyPricesView />
      </Suspense>
    </SubPage>
  );
}
