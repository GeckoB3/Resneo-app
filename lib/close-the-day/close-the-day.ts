/**
 * "Close the day" (web functionality and UX review 2026-12-02, DD-13 and DD-14, Phase 1).
 *
 * `GET /api/venue/close-the-day` (Bearer, optional `?date=YYYY-MM-DD`) lists the visits that have
 * ended but are not settled, those from the seven days before, and open sales from earlier days.
 * Staff choose what happened to each one: nothing here changes a visit on its own, and nothing is
 * suggested or pre-selected (owner decisions 6 and 7).
 *
 * This module is the answer's shape, the tolerant reading of it (one odd row never breaks the
 * card), when the card shows, and what "Mark complete" sends for a visit.
 */

export type CloseDayCurrency = 'GBP' | 'EUR';

/** The visit statuses the route lists: ended, still owing an outcome. */
export type CloseDayVisitStatus = 'Booked' | 'Confirmed' | 'Seated';

export interface CloseDayVisit {
  /** The row to act on: the visit's lead service. */
  booking_id: string;
  group_booking_id: string | null;
  /** Every live service of the visit (each is started and completed on its own). */
  booking_ids: string[];
  date: string;
  start_time: string;
  end_time: string;
  client_name: string;
  services: string[];
  staff: string[];
  status: CloseDayVisitStatus;
  arrived: boolean;
  owed_pence: number | null;
  currency: CloseDayCurrency;
  checkout_available: boolean;
}

export interface CloseDayStaleSale {
  sale_id: string;
  sale_number: number | null;
  opened_at: string;
  client_name: string | null;
  to_pay_pence: number;
  currency: CloseDayCurrency;
}

export interface CloseTheDayResponse {
  date: string;
  now_local: string;
  last_end_time: string | null;
  day_over: boolean;
  visits: CloseDayVisit[];
  earlier_visits: CloseDayVisit[];
  stale_open_sales: CloseDayStaleSale[];
}

/** What a 404 (a web deploy older than the route) and an empty day both read as. */
export const EMPTY_CLOSE_THE_DAY: CloseTheDayResponse = {
  date: '',
  now_local: '',
  last_end_time: null,
  day_over: false,
  visits: [],
  earlier_visits: [],
  stale_open_sales: [],
};

const VISIT_STATUSES: readonly string[] = ['Booked', 'Confirmed', 'Seated'];

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length > 0) : [];
}

function currencyOf(v: unknown): CloseDayCurrency {
  return v === 'EUR' ? 'EUR' : 'GBP';
}

function hhmm(v: unknown): string {
  return str(v).slice(0, 5);
}

function normaliseVisit(v: unknown): CloseDayVisit | null {
  if (typeof v !== 'object' || v === null) return null;
  const row = v as Record<string, unknown>;
  const bookingId = str(row.booking_id);
  if (!bookingId) return null;
  const status = str(row.status);
  // A status the card cannot act on (a newer server's) is left out rather than offered wrongly.
  if (!VISIT_STATUSES.includes(status)) return null;
  const bookingIds = strList(row.booking_ids);
  return {
    booking_id: bookingId,
    group_booking_id: typeof row.group_booking_id === 'string' && row.group_booking_id ? row.group_booking_id : null,
    booking_ids: bookingIds.length > 0 ? bookingIds : [bookingId],
    date: str(row.date),
    start_time: hhmm(row.start_time),
    end_time: hhmm(row.end_time),
    client_name: str(row.client_name),
    services: strList(row.services),
    staff: strList(row.staff),
    status: status as CloseDayVisitStatus,
    arrived: row.arrived === true,
    owed_pence: typeof row.owed_pence === 'number' && Number.isFinite(row.owed_pence) ? row.owed_pence : null,
    currency: currencyOf(row.currency),
    checkout_available: row.checkout_available === true,
  };
}

function normaliseSale(v: unknown): CloseDayStaleSale | null {
  if (typeof v !== 'object' || v === null) return null;
  const row = v as Record<string, unknown>;
  const saleId = str(row.sale_id);
  if (!saleId) return null;
  return {
    sale_id: saleId,
    sale_number: typeof row.sale_number === 'number' ? row.sale_number : null,
    opened_at: str(row.opened_at),
    client_name: typeof row.client_name === 'string' && row.client_name ? row.client_name : null,
    to_pay_pence: typeof row.to_pay_pence === 'number' ? row.to_pay_pence : 0,
    currency: currencyOf(row.currency),
  };
}

function list<T>(v: unknown, each: (row: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  return v.map(each).filter((row): row is T => row !== null);
}

/** Reads the route's answer, filling anything left out. Anything unreadable is an empty day. */
export function normaliseCloseTheDay(body: unknown): CloseTheDayResponse {
  if (typeof body !== 'object' || body === null) return EMPTY_CLOSE_THE_DAY;
  const b = body as Record<string, unknown>;
  return {
    date: str(b.date),
    now_local: hhmm(b.now_local),
    last_end_time: typeof b.last_end_time === 'string' && b.last_end_time ? hhmm(b.last_end_time) : null,
    day_over: b.day_over === true,
    visits: list(b.visits, normaliseVisit),
    earlier_visits: list(b.earlier_visits, normaliseVisit),
    stale_open_sales: list(b.stale_open_sales, normaliseSale),
  };
}

/**
 * The card shows once the day is over and a visit of it is unsettled, or whenever an earlier
 * visit or an open sale from an earlier day waits. Before the day's last appointment ends, today's
 * visits are not listed: they are still the diary's.
 */
export function shouldShowCloseTheDay(data: CloseTheDayResponse | null | undefined): boolean {
  if (!data) return false;
  return (data.day_over && data.visits.length > 0) || data.earlier_visits.length > 0 || data.stale_open_sales.length > 0;
}

/** One status change Mark complete sends: `PATCH /api/venue/bookings/{bookingId}`. */
export type MarkCompleteStep = { bookingId: string; status: 'Seated' | 'Completed' };

/**
 * What Mark complete sends for a visit, in order. Starting and completing belong to each service
 * (web #187: the server writes them to one row), and the server does not let a booked service
 * jump straight to Completed, so each booked or confirmed service is started, then completed, as
 * the booking sheet's Start and Complete would. A service already started is only completed; one
 * already completed (or cancelled, or a no-show) is left alone.
 *
 * `rowStatuses` are the services' own statuses when known (a visit of more than one service); a
 * service missing from it takes the visit's status.
 */
export function planMarkComplete(
  visit: Pick<CloseDayVisit, 'booking_ids' | 'status'>,
  rowStatuses?: ReadonlyMap<string, string> | null,
): MarkCompleteStep[] {
  const steps: MarkCompleteStep[] = [];
  for (const bookingId of visit.booking_ids) {
    const status = rowStatuses?.get(bookingId) ?? visit.status;
    if (status === 'Booked' || status === 'Confirmed') {
      steps.push({ bookingId, status: 'Seated' }, { bookingId, status: 'Completed' });
    } else if (status === 'Seated' || status === 'Started') {
      steps.push({ bookingId, status: 'Completed' });
    }
  }
  return steps;
}

/** A visit's key in the card: the lead row, which is unique to the visit. */
export function closeDayVisitKey(visit: Pick<CloseDayVisit, 'booking_id'>): string {
  return visit.booking_id;
}

/** The answer with one visit taken out (after staff settled it), wherever it was listed. */
export function withoutVisit(data: CloseTheDayResponse, bookingId: string): CloseTheDayResponse {
  return {
    ...data,
    visits: data.visits.filter((v) => v.booking_id !== bookingId),
    earlier_visits: data.earlier_visits.filter((v) => v.booking_id !== bookingId),
  };
}

/** The answer with one open sale taken out (after staff voided it). */
export function withoutSale(data: CloseTheDayResponse, saleId: string): CloseTheDayResponse {
  return { ...data, stale_open_sales: data.stale_open_sales.filter((s) => s.sale_id !== saleId) };
}
