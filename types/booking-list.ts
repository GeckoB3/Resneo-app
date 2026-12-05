import type { ApiCardState } from '@/lib/booking/card-hold';

/**
 * `money_display`: a booking's money worked out once on the server (web
 * `src/lib/booking/money-display.ts` (web repo), codebase health plan §2.2). The
 * app shows it as it is instead of working the money out again. Hand-written
 * subset of the web's types; `lib/api/response-schemas.ts` (copied from the web)
 * is the contract. `text` may hold "{amount}", filled with `pence` in `currency`
 * (`fillMoney`).
 */
export interface MoneyText {
  text: string;
  pence: number | null;
}

export interface MoneyBadge extends MoneyText {
  tone: 'warning' | 'success' | 'info' | 'neutral' | 'danger';
}

/** What a booking's money is called: a payment when it is the whole price (web decision D1). */
export type MoneyWord = 'deposit' | 'payment';

/** The row block: list, calendar grid and day sheet rows (web `MoneyDisplayRow`). */
export interface MoneyDisplayRow {
  v: 1;
  currency: 'GBP' | 'EUR';
  /** Null when the booking asks for no money. */
  word: MoneyWord | null;
  paid_in_full: boolean;
  /** A live booking still owes its deposit or payment. */
  owes_capture: boolean;
  deposit_failed: boolean;
  /** Cancelled or no-show: nothing is due. */
  owes_nothing: boolean;
  card_state: ApiCardState | null;
  badge: MoneyBadge | null;
}

/**
 * Subset of a row from GET /api/venue/bookings/list (the route returns far
 * more; these are the fields the mobile list renders/filters on).
 * @see _reference/reserve-ni/src/app/api/venue/bookings/list/route.ts
 */
export interface BookingListRow {
  id: string;
  booking_date: string;
  booking_time: string | null;
  party_size: number;
  status: string;
  guest_name: string;
  /** Guest contact UUID — present when the booking is linked to a guest profile. */
  guest_id?: string | null;
  /** Guest phone number — used for extended search (phone / email / name). */
  guest_phone?: string | null;
  /** Guest email address — used for extended search (phone / email / name). */
  guest_email?: string | null;
  deposit_status: string | null;
  /** Deposit amount in pence from the DB row — lets the row show a formatted figure. */
  deposit_amount_pence?: number | null;
  /** "payment" when that amount is the whole price, else "deposit"; absent from older servers. */
  deposit_word?: 'payment' | 'deposit' | null;
  /** Group booking UUID — present for multi-guest visits. */
  group_booking_id?: string | null;
  /**
   * Per-person label on group people visits ("Person 1", a name…). Returned by
   * the list route; lets `collapseMultiServiceVisits` tell a multi-service visit
   * (no label) from a group booking (each person labelled).
   */
  person_label?: string | null;
  /**
   * Set by `collapseMultiServiceVisits` on a line that stands for part of a
   * visit whose other services are on another day (in view, or not).
   */
  visit_spans_days?: boolean;
  visit_rest_hidden?: boolean;
  /** Every service of a multi-service visit's day, on its representative line. */
  visit_service_names?: string[];
  booking_model?: string | null;
  booking_item_name?: string | null;
  /** Appointment anchors — practitioner venues use practitioner_id, unified use calendar_id. */
  practitioner_id?: string | null;
  calendar_id?: string | null;
  /**
   * Set on a class, event or resource booking (the route returns them). Such a row is not an
   * appointment on a calendar, which the "Other people's diaries" check reads (roles plan §5.11).
   */
  class_instance_id?: string | null;
  experience_event_id?: string | null;
  resource_id?: string | null;
  /** Resolved column name for unified venues. */
  calendar_name?: string | null;
  appointment_service_id?: string | null;
  service_item_id?: string | null;
  service_variant_id?: string | null;
  service_variant_name?: string | null;
  /** The visit's end, for a rebook's length and the upcoming/previous split. */
  booking_end_time?: string | null;
  estimated_end_time?: string | null;
  addons_count?: number;
  booking_addon_labels?: string[];
  guest_attendance_confirmed_at?: string | null;
  staff_attendance_confirmed_at?: string | null;
  client_arrived_at?: string | null;
  source?: string | null;
  /** The collective page the booking was made through; null when booked direct. */
  collective_id?: string | null;
  /** That collective's name ('Collective' when unknown); null when booked direct. */
  collective_name?: string | null;
  /**
   * Card on file (web card-on-file-plan §10): `protected`, `waiting`, `not_needed` or `charged` on a
   * card-hold booking, null otherwise. Absent from older servers.
   */
  card_state?: ApiCardState | null;
  /** The row's money as the server worked it out; absent from older servers (see `moneyFrom`). */
  money_display?: MoneyDisplayRow | null;
}

export interface BookingsListResponse {
  bookings: BookingListRow[];
  /** PERF-2: a range asked for with `limit` holds more rows than `max_rows`. */
  truncated?: boolean;
  max_rows?: number;
}
