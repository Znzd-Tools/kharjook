import { PortfolioPlanView } from '@/features/money-plan/components/PortfolioPlanView';
import { SubPage } from '@/shared/components/SubPage';

export default function Page() {
  return (
    <SubPage title="برنامهٔ سبد" back="/assets">
      <PortfolioPlanView />
    </SubPage>
  );
}
