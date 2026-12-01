import type { ApiCardState } from '@/lib/booking/card-hold';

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
}

export interface BookingsListResponse {
  bookings: BookingListRow[];
  /** PERF-2: a range asked for with `limit` holds more rows than `max_rows`. */
  truncated?: boolean;
  max_rows?: number;
}
