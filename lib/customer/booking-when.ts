import { todayInZone } from '@/lib/retail/report-dates';

/** What decides whether a booking is still to come. */
export interface BookingWhenRow {
  booking_date: string;
  starts_at?: string;
  ends_at?: string | null;
  time_zone?: string;
  visit_key?: string | null;
}

/**
 * Still to come: it has not finished, on the real clock (portal review, 20 Dec 2026). The list
 * compared the booking's date with `new Date().toISOString()`, the UTC date, so in summer time
 * yesterday's bookings stayed under Upcoming until 1am, and a booking that finished this morning
 * stayed there until midnight. The server sends each row's start and end as instants; a row from
 * an older server falls back to its date against today in the business's zone.
 */
export function isUpcomingCustomerBooking(row: BookingWhenRow, now: Date = new Date()): boolean {
  const end = Date.parse(row.ends_at ?? row.starts_at ?? '');
  if (Number.isFinite(end)) return end > now.getTime();
  return row.booking_date >= todayInZone(row.time_zone || 'Europe/London', now);
}

/**
 * Splits rows into upcoming and past with a visit kept whole: a visit is upcoming while any of
 * its services is still to come, so it is never shown half under each heading.
 */
export function splitUpcomingPast<T extends BookingWhenRow>(rows: readonly T[], now: Date = new Date()): { upcoming: T[]; past: T[] } {
  const upcomingVisits = new Set(
    rows.filter((r) => r.visit_key && isUpcomingCustomerBooking(r, now)).map((r) => r.visit_key as string),
  );
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const r of rows) {
    const isUpcoming = r.visit_key ? upcomingVisits.has(r.visit_key) : isUpcomingCustomerBooking(r, now);
    (isUpcoming ? upcoming : past).push(r);
  }
  return { upcoming, past };
}
