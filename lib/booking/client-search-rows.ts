/**
 * Searching the Appointments list for a client (UX audit AD-4).
 *
 * The search used to look only through the day on screen, so a client with a booking next week was
 * "No appointments". It now finds the client's bookings on every date (`useClientBookingsSearch`),
 * and these pure steps put them with the rows already on screen: what matches, and in what order.
 */
import { bookedServiceName } from '@/lib/booking/service-with-option';
import type { BookingListRow } from '@/types/booking-list';

/** The rows on screen and the found clients' bookings on every date, each booking once. */
export function withClientSearchRows(
  shown: readonly BookingListRow[],
  found: readonly BookingListRow[],
): BookingListRow[] {
  if (found.length === 0) return [...shown];
  const ids = new Set(shown.map((row) => row.id));
  return [...shown, ...found.filter((row) => !ids.has(row.id))];
}

/**
 * Whether a row answers what was typed: the client's name, phone or email, the service, or the
 * booking's reference with or without its hyphens. A client the server matched counts on their id
 * alone, since it can match on something the row does not carry (a second phone format, a name
 * changed since the booking).
 */
export function matchesBookingSearch(
  row: BookingListRow,
  search: string,
  matchedClientIds: ReadonlySet<string>,
): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  if (row.guest_id && matchedClientIds.has(row.guest_id)) return true;
  const reference = row.id.toLowerCase();
  const bareTerm = term.replace(/-/g, '');
  return (
    [row.guest_name, row.guest_phone, row.guest_email, bookedServiceName(row)].some((value) =>
      (value ?? '').toLowerCase().includes(term),
    ) ||
    reference.includes(term) ||
    (bareTerm.length > 0 && reference.replace(/-/g, '').includes(bareTerm))
  );
}

function compareWhen(a: BookingListRow, b: BookingListRow): number {
  return (
    a.booking_date.localeCompare(b.booking_date) ||
    (a.booking_time ?? '').localeCompare(b.booking_time ?? '')
  );
}

export interface ClientSearchSection {
  key: 'upcoming' | 'past';
  title: string;
  rows: BookingListRow[];
}

/** Today and later first, soonest at the top; then the past, latest at the top. Empty parts are left out. */
export function clientSearchSections(rows: readonly BookingListRow[], today: string): ClientSearchSection[] {
  const upcoming = rows.filter((row) => row.booking_date >= today).sort(compareWhen);
  const past = rows.filter((row) => row.booking_date < today).sort((a, b) => compareWhen(b, a));
  const sections: ClientSearchSection[] = [
    { key: 'upcoming', title: 'Today and upcoming', rows: upcoming },
    { key: 'past', title: 'Past', rows: past },
  ];
  return sections.filter((section) => section.rows.length > 0);
}
