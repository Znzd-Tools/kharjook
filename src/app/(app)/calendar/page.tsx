import { FinancialCalendar } from '@/features/deadlines/v2/FinancialCalendar';

export const metadata = { title: 'تقویم مالی' };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  return <FinancialCalendar monthly={(await searchParams).view === 'month'} />;
}
