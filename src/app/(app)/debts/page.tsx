import { DebtsView } from '@/features/money-plan/components/DebtsView';
import { SubPage } from '@/shared/components/SubPage';

export default function Page() {
  return (
    <SubPage title="بدهی‌ها" back="/deadlines">
      <DebtsView />
    </SubPage>
  );
}
