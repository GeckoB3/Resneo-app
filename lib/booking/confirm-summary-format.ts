/**
 * How the staff booking wizard's review and confirmation write a date, a time and a list of names.
 * Moved out of `ConfirmStep.tsx` unchanged, to keep that file under the big-file limit.
 */
import { formatBookingTime } from '@/lib/booking/booking-format';

/** "Friday 4 December 2026". */
export function formatSummaryDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year!, month! - 1, day!);
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** "14:30". */
export const formatSummaryTime = formatBookingTime;

/** "Steph and Amy" / "Steph, Amy and Bea". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
