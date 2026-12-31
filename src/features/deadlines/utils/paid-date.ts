import { formatJalaali, parseJalaali } from '@/shared/utils/jalali';

/**
 * The day a due item was really paid: the asked day, or today. Null when the
 * asked day is not a valid date or is in the future.
 */
export function resolvePaidDate(asked: string | undefined, today: string): string | null {
  if (!asked) return today;
  const parsed = parseJalaali(asked);
  if (!parsed) return null;
  const date = formatJalaali(parsed);
  return date > today ? null : date;
}
