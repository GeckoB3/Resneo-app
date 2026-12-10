import type { CardHoldSummary } from '@/lib/booking/card-hold';
import type { BookingTimelineEventRow } from '@/lib/booking/booking-timeline';
import type { ContactsHiddenFlag } from '@/types/staff';
import type { BookingModel } from '@/types/venue';
import type { MoneyDisplayRow, MoneyText } from '@/types/booking-list';

/** One line of the money breakdown (web `MoneyLine`, src/lib/booking/money-display.ts (web repo)). */
export interface MoneyLine {
  key: string;
  kind:
    | 'service'
    | 'addon'
    | 'visit_line'
    | 'booking_total'
    | 'visit_total'
    | 'paid_online'
    | 'paid_so_far'
    | 'outstanding';
  label: string;
  pence: number | null;
  /** Said in place of an amount ("Price not set"). */
  note: string | null;
  emphasis: boolean;
  indent: boolean;
}

/**
 * The full `money_display` block on GET `bookings/[id]` and `[id]/summary` (web `MoneyDisplay`,
 * codebase health plan §2.2): the row block plus the totals, the payments header and the lines.
 */
export interface MoneyDisplay extends MoneyDisplayRow {
  total_pence: number | null;
  visit_total_pence: number | null;
  paid_pence: number;
  online_paid_pence: number | null;
  balance_due_pence: number | null;
  /** The collapsed "Payments & confirmation" header's one fact ("{amount} due", "Paid in full"). */
  header: MoneyText;
  lines: MoneyLine[];
}

/** Booking lifecycle statuses — matches PostgreSQL enum and web dashboard. */
export const BOOKING_STATUSES = [
  'Pending',
  'Booked',
  'Confirmed',
  'Seated',
  'Completed',
  'No-Show',
  'Cancelled',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Guest row embedded in GET /api/venue/bookings/[id]. */
export interface BookingDetailGuest {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  visit_count?: number | null;
  last_visit_date?: string | null;
  /** Across a collective that shares the client (absent on older servers); null reads as visit_count. */
  combined_visit_count?: number | null;
  combined_last_visit_date?: string | null;
  tags?: string[] | null;
  customer_profile_notes?: string | null;
}

export interface BookingTableAssignment {
  id: string;
  name: string;
}

/**
 * Whole-booking payment state derived live by the server from the paid deposit
 * plus the in-person payments ledger (Tap to Pay design doc §5.5).
 * `unpaid` / `deposit_paid` / `partially_paid` are NORMAL states, never errors.
 */
export type BookingPaymentState =
  | 'unpaid'
  | 'deposit_paid'
  | 'partially_paid'
  | 'paid'
  | 'refunded';

/**
 * One in-person payment ledger row (`booking_payments`) from the full booking
 * GET. Service-role table — the authenticated staff GET is the app's only read
 * path (§9). The refund action posts a row's `id` as `payment_id`.
 */
export interface BookingPaymentRow {
  id: string;
  /** Which booking of the visit the row is anchored to (§5.7); older payloads omit it. */
  booking_id?: string;
  method: 'card_present' | 'cash' | 'external' | 'online';
  status: 'pending' | 'succeeded' | 'failed' | 'refunded';
  amount_pence: number;
  note: string | null;
  created_at: string;
  /**
   * Stripe PaymentIntent behind a card row — the row's true identity, and how a
   * client recognises the attempt it just drove. Optional: cash/external rows
   * have none, and older payloads omitted it entirely.
   */
  stripe_payment_intent_id?: string | null;
  /**
   * Set on a payment the till took (the booking read projects them here): its real method. Such a
   * payment is never a recorded one to remove, and only its own business refunds it (web 2026-11-05).
   */
  pos_method?: string | null;
  /** A till payment: what has been refunded from the visit's share (its amount is what is left). */
  pos_refunded_pence?: number | null;
}

/**
 * The visit behind a booking's balance (§5.7). A multi-service visit or group
 * booking is several `bookings` rows sharing a `group_booking_id`, and taking
 * payment settles all of them in ONE collection — so the balance staff see is
 * the visit's, not the opened line's. `booking_count` is 1 for a standalone
 * appointment, in which case there is nothing extra to tell staff.
 */
export interface VisitPayment {
  booking_count: number;
  booking_ids: string[];
  /** Visit price; null when any line's price cannot be resolved (§5.7). */
  total_pence: number | null;
  amount_paid_pence: number;
  balance_due_pence: number | null;
  /**
   * What each service of the visit costs, in visit order. Optional: older
   * payloads omit it, and the backend only resolves names for a real multi-line
   * visit (a standalone booking already carries `service_variant_name`).
   */
  lines?: VisitPaymentLine[];
}

/** One priced service of a visit. */
export interface VisitPaymentLine {
  booking_id: string;
  /** Service name when resolvable; null for an unnamed or non-variant line. */
  name: string | null;
  /** This line's price; null when it cannot be determined (§5.7). */
  total_pence: number | null;
}

/**
 * Sent email/SMS row merged from communication_logs + legacy communications.
 * @see (web repo) src/lib/booking/load-booking-detail-bundle.ts
 */
export interface BookingCommunicationRow {
  id: string;
  message_type: string;
  channel: string;
  status: string;
  created_at: string;
  recipient: string | null;
  error_message?: string | null;
}

/** Immutable add-on snapshot row stored at booking time (booking_addons). */
export interface BookingDetailAddon {
  id?: string;
  addon_id: string | null;
  addon_group_id?: string | null;
  addon_name_snapshot: string;
  addon_group_name_snapshot?: string | null;
  price_pence_at_booking: number;
  duration_minutes_at_booking: number;
}

/**
 * Mobile subset of GET /api/venue/bookings/[id] (and /summary prefetch).
 * @see _reference/reserve-ni/src/app/api/venue/bookings/[id]/route.ts
 */
export interface BookingDetail extends ContactsHiddenFlag {
  /**
   * The service has already happened (arrived, started, finished, or its start has passed): an
   * add-on change keeps its times and is not checked against the diary (web, 3 Dec 2026).
   */
  addons_keep_times?: boolean;
  id: string;
  status: BookingStatus;
  /**
   * The row's version (the full GET spreads the booking row). The staff edit sheets send it back
   * as `expected_updated_at`, so a sheet opened before a colleague's change cannot quietly undo it
   * (web QA X-F2). Absent from older servers.
   */
  updated_at?: string | null;
  booking_date: string;
  /** HH:mm from API (full GET normalises to 5 chars). */
  booking_time: string;
  booking_end_time?: string | null;
  /**
   * Venue-local wall-clock end encoded as UTC. The ONLY end a guest-created
   * appointment has: `booking_end_time` is written only when the create request
   * supplies one, which among the guest flows only the resource ones do.
   * Read it via `resolveBookingCoreDurationMinutes`, never on its own.
   */
  estimated_end_time?: string | null;
  /**
   * Raw `bookings.processing_time_blocks` — the processing pattern snapshotted
   * from the catalogue when this booking was made. Deliberately `unknown`: it is
   * a JSON column the app only ever hands to `parseProcessingTimeBlocks`.
   *
   * `undefined` means "not loaded", which is NOT the same as "this booking has
   * none": sending `[]` for a row we never read would clear real processing time
   * on save.
   */
  processing_time_blocks?: unknown;
  party_size: number;
  guest_id: string;
  guest: BookingDetailGuest | null;
  /**
   * The email captured on the BOOKING row (the full GET spreads it). Usually a
   * copy of the guest's, but it is the only contact a booking taken without a
   * guest profile has — and the web messages that address rather than refusing
   * (`send-custom-booking-message.ts` ~159-162 falls back to it), so the
   * composer treats it as reachable too.
   */
  guest_email?: string | null;
  special_requests?: string | null;
  internal_notes?: string | null;
  dietary_notes?: string | null;
  occasion?: string | null;
  deposit_status?: string | null;
  deposit_amount_pence?: number | null;
  /**
   * When a staff booking waiting for its deposit is cancelled if still unpaid (web
   * deposit-handling plan DH2, 26 Nov 2026; the full GET spreads the row). Null on a booking staff
   * kept and on bookings made before it; absent from older servers.
   */
  deposit_cancel_at?: string | null;
  /**
   * The owed-deposit line and "Keep without deposit", worked out by the server (web codebase
   * standards plan P4.3). Absent from older servers: the app then works them out itself.
   */
  deposit_owed_line?: string | null;
  can_keep_without_deposit?: boolean;
  /**
   * A cancel now is past the deadline and would keep the card hold or a deposit paid online, so
   * the cancel asks "Who cancelled?" and sends `cancelled_by` (web R1125-F4). Absent from older
   * servers: nothing is asked.
   */
  cancel_asks_who?: boolean;
  /** The paid deposit was taken in cash at the desk (web GET `deposit_taken_in_cash`, QA PAY-A-F17). */
  deposit_taken_in_cash?: boolean | null;
  /**
   * In the cancel's answer (PATCH, merged into the detail): a deposit taken in cash, cancelled in
   * time, that the business is asked to give back or keep (web QA PAY-A-F17).
   */
  cash_deposit_to_settle?: { amount_pence: number; booking_ids?: string[]; currency?: string | null } | null;
  /** The question's body for what applies (card, deposit or both); null when it does not ask. */
  cancel_question_message?: string | null;
  keep_without_deposit?: { label: string; title: string; message: string; confirm_label: string } | null;
  /** What a gift voucher paid of the deposit or payment online (web online voucher plan). */
  voucher_paid_pence?: number | null;
  area_name?: string | null;
  service_variant_name?: string | null;
  service_variant_price_pence?: number | null;
  /** The service's name when the booking was made (trigger-written on the row). */
  service_name_snapshot?: string | null;
  /**
   * The service line's price when the booking was made (web migration 20270212120000):
   * every price row reads this first, so a later catalogue edit does not rewrite what the
   * client was quoted. Null on legacy rows, where the live option price is the fallback.
   */
  service_price_snapshot_pence?: number | null;
  inferred_booking_model?: BookingModel | null;
  /** Class booking: its session (the full GET spreads the row). */
  class_instance_id?: string | null;
  /** Event booking: its occurrence. */
  experience_event_id?: string | null;
  /** Resource booking: the resource (such rows also carry it as `calendar_id`). */
  resource_id?: string | null;
  table_assignments?: BookingTableAssignment[];
  /** Add-on snapshots + totals (full GET). */
  addons?: BookingDetailAddon[];
  addons_total_price_pence?: number | null;
  addons_total_duration_minutes?: number | null;
  /** Attendance + arrival timestamps. */
  guest_attendance_confirmed_at?: string | null;
  staff_attendance_confirmed_at?: string | null;
  client_arrived_at?: string | null;
  checked_in_at?: string | null;
  /** Booking origin ("Online", "Phone", "Walk-in"…) — full GET spreads the row. */
  source?: string | null;
  created_at?: string;
  /** Guest self-service cancel cutoff (ISO timestamp). */
  cancellation_deadline?: string | null;
  /** Appointment anchors (model B / unified). */
  appointment_service_id?: string | null;
  service_item_id?: string | null;
  practitioner_id?: string | null;
  calendar_id?: string | null;
  /** Practitioner/calendar display name when the API joins it (optional). */
  practitioner_name?: string | null;
  service_variant_id?: string | null;
  /** Service delivery location (web 2026-06: online / client-address services). */
  location_type?: string | null;
  client_address_line1?: string | null;
  client_address_line2?: string | null;
  client_address_city?: string | null;
  client_address_postcode?: string | null;
  /**
   * Online joining details (web 2026-08). Resolved live from the service — so a
   * corrected link reaches the team — by the FULL GET only; the /summary prefetch
   * spreads the booking row and never carries them.
   */
  online_meeting_url?: string | null;
  online_meeting_info?: string | null;
  /** Multi-service visit / group booking link (full GET spreads the row). */
  group_booking_id?: string | null;
  /** A visit across businesses (web split-visit plan 8.2); the visit card reads its other parts by it. */
  linked_visit_id?: string | null;
  /** The booking's own business (the full GET spreads the row). */
  venue_id?: string;
  /**
   * A linked or collective partner's booking: whose it is and what the link allows (full GET; null
   * for this business's own booking; absent from older servers). Lets a screen opened without the
   * link context, such as "View booking" after booking on a partner's calendar, offer only what the
   * link allows.
   */
  viewer_link?: {
    venue_id: string;
    venue_name: string | null;
    act: string;
    pii: boolean;
    /** Both businesses are in one collective (web 2026-11-22; absent from an older server). */
    in_collective?: boolean;
  } | null;
  /** Per-person label on group people visits ("Person 1", a name…). */
  person_label?: string | null;
  /**
   * Card-hold summary (full GET, §9.1); null when the booking has no hold row.
   * Absent on the /summary prefetch — `resolveCardHoldUiState` falls back to an
   * enum-only state from `deposit_status` until the full payload lands.
   */
  card_hold?: CardHoldSummary | null;
  /** Configured payment requirement of the booked service (full GET, optional). */
  service_payment_requirement?: string | null;
  /**
   * In-person payments (§6.6). These are VISIT-scoped (§5.7): taking payment
   * settles every booking sharing this one's `group_booking_id`, so
   * `amount_paid_pence`, `payment_state` and `balance_due_pence` cover the
   * whole visit. `booking_total_price_pence` stays THIS row's resolved price.
   * `balance_due_pence` is null when the price cannot be resolved — the Take
   * payment sheet then requires a staff-entered amount (§5.7).
   */
  booking_total_price_pence?: number | null;
  amount_paid_pence?: number | null;
  payment_state?: BookingPaymentState | null;
  balance_due_pence?: number | null;
  /** Visit breakdown behind the balance above (§5.7); absent on older payloads. */
  visit_payment?: VisitPayment | null;
  /**
   * A visit's services this person cannot see (Hidden other diaries, web QA BKG-B-F16). Above 0,
   * every change to the whole visit is refused, so it is not offered. Absent from older servers.
   */
  visit_hidden_booking_count?: number;
  /**
   * A visit across businesses waiting on its one pay link (web QA 2026-11-21 COLLECTIVE-PAY-13):
   * that link covers every business, and which parts are paid or still owed. The words come from
   * the server. Null otherwise; absent on older servers.
   */
  visit_pay_link?: VisitPayLink | null;
  /** In-person payment ledger rows (full GET only; newest first). Visit-wide. */
  payments?: BookingPaymentRow[];
  /**
   * False when the booking holds payment records (a deposit, a payment, a fee) and can never be
   * deleted (POS plan P0-3); the server refuses with 409 `BOOKING_HAS_MONEY`. Absent on older
   * servers, which still allow the delete.
   */
  can_delete?: boolean;
  /**
   * The booking's money as the server worked it out (codebase health plan §2.2). Absent from older
   * servers: `moneyFrom` (`lib/booking/money-display-view.ts`) then works it out here.
   */
  money_display?: MoneyDisplay | null;
  /** Present on full GET; summary returns empty arrays. */
  events?: BookingTimelineEventRow[];
  communications?: BookingCommunicationRow[];
}

/** PATCH /api/venue/bookings/[id] — status-only updates for v1 mobile actions. */
export interface UpdateBookingStatusPayload {
  status: BookingStatus;
}

/** GET /api/venue/bookings/[id] `visit_pay_link`: the visit's one open pay link. */
export interface VisitPayLink {
  checkout_id: string;
  expires_at: string;
  /** The client's last card was declined; the link is open for another. */
  card_declined: boolean;
  /** Server words: "One payment link covers every business in this visit. ..." */
  summary: string;
  parts: {
    venue_id: string;
    business_name: string;
    is_this_business: boolean;
    due_pence: number;
    hold_fee_pence: number;
    status: 'paid' | 'owed' | 'card_needed' | 'nothing_due';
    /** Server words: "Aura Hair Studio: £15.00 deposit, paid at the desk." */
    line: string;
  }[];
}
