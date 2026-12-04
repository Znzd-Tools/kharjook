import { jalaaliWeekday, parseJalaali } from '@/shared/utils/jalali';

export const JALALI_WEEKDAYS_FULL = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

/** 0 = شنبه … 6 = جمعه, or null for a bad date. */
export function weekdayOf(dateString: string): number | null {
  const d = parseJalaali(dateString);
  return d ? jalaaliWeekday(d) : null;
}
