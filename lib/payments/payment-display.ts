/**
 * In-person payments (Tap to Pay): pure display + gating helpers.
 *
 * Single source of truth for the §3.4 button gate and the neutral
 * payment-state labels, so the frictionless rules cannot drift between
 * surfaces (docs: TAP_TO_PAY_DESIGN_AND_IMPLEMENTATION §3, §7.8).
 *
 * Everything here is a pure function: no React, no SDK, unit-testable.
 * `payment_state ∈ {unpaid, deposit_paid, partially_paid}` is rendered as
 * neutral information, never as a blocking error or required-action callout.
 */

import { serviceWithOption } from '@/lib/booking/service-with-option';
import { formatPence, parsePoundsToPence } from '@/lib/format';
import {
  failedCardAttempts,
  isKnownFailedCardRow,
  type FailedCardAttempt,
} from '@/lib/payments/failed-attempts';
import type {
  BookingDetail,
  BookingPaymentRow,
  BookingPaymentState,
  VisitPayment,
} from '@/types/booking-detail';

/**
 * The money facts the panel's hero shows at a glance (web #190's visit summary
 * footer: "Visit total" / "Total", then what is outstanding). Null when the
 * booking carries no money at all. `outstandingPence` is null when the price
 * is unknown; `settled` is true when nothing is owed.
 */
export interface MoneyAtAGlance {
  totalLabel: 'Visit total' | 'Total';
  totalPence: number | null;
  outstandingPence: number | null;
  settled: boolean;
}

/**
 * The service line's price as the web reads it: the snapshot taken when the booking was made,
 * else the option's live price for rows made before the snapshot existed, else 0.
 */
export function agreedServicePricePence(booking: BookingDetail): number {
  return booking.service_price_snapshot_pence ?? booking.service_variant_price_pence ?? 0;
}

export function buildMoneyAtAGlance(booking: BookingDetail): MoneyAtAGlance | null {
  const visit = booking.visit_payment ?? null;
  const isVisit = !!visit && visit.booking_count > 1;
  const computed =
    agreedServicePricePence(booking) + (booking.addons_total_price_pence ?? 0);
  const totalPence = isVisit
    ? visit!.total_pence
    : booking.booking_total_price_pence != null && booking.booking_total_price_pence > 0
      ? booking.booking_total_price_pence
      : computed > 0
        ? computed
        : null;
  const amountPaid = (isVisit ? visit!.amount_paid_pence : booking.amount_paid_pence) ?? 0;
  const outstanding = (isVisit ? visit!.balance_due_pence : booking.balance_due_pence) ?? null;
  const depositPaid =
    booking.deposit_status === 'Paid' && (booking.deposit_amount_pence ?? 0) > 0;
  if (totalPence == null && amountPaid <= 0 && !depositPaid && outstanding == null) return null;
  return {
    totalLabel: isVisit ? 'Visit total' : 'Total',
    totalPence,
    outstandingPence: outstanding,
    settled: outstanding === 0,
  };
}

/**
 * Whether what the client paid online was the booking's whole price, not a deposit (owner, 26 Nov
 * 2026: a full payment is never called a deposit). The service says so, or the money does: what was
 * paid covers the booking's total, the rule the web and the confirmation emails use.
 */
export function bookingPaidInFull(booking: BookingDetail): boolean {
  if (booking.service_payment_requirement === 'full_payment') return true;
  const paid = booking.deposit_amount_pence ?? 0;
  const total = resolveBookingTotalPence(booking) ?? 0;
  return paid > 0 && total > 0 && paid >= total;
}

/**
 * The deposit's part of the collapsed Details summary ("1 person · Deposit pending"). The bare
 * status read as the booking's own: a kept booking said "Booked" in its header and "1 person ·
 * Pending" here (web live round 27 Nov 2026). Null when there is nothing to say.
 */
export function depositSummaryPart(input: {
  /** The deposit status worth showing (not "Not Required"), or null. */
  status: string | null | undefined;
  hasAmount: boolean;
  paidInFull: boolean;
}): string | null {
  const word = input.paidInFull ? 'Payment' : 'Deposit';
  if (input.status) return `${word} ${input.status.toLowerCase()}`;
  return input.hasAmount ? word : null;
}

/** The tones the deposit badge uses; the same names as `Badge`'s. */
export type DepositBadgeTone = 'warning' | 'success' | 'neutral' | 'accent';

/**
 * The deposit badge on the hero, shown ONLY when money is owed, held, charged
 * or otherwise worth a glance (web #190: a paid deposit is a line in the money
 * footer, not a badge). Card-hold entities are the caller's: `resolveCardHoldUiState`
 * has the richer pill for them. Live statuses only: a cancelled booking does
 * not owe a deposit.
 */
export function depositBadge(
  booking: Pick<
    BookingDetail,
    'deposit_status' | 'deposit_amount_pence' | 'service_payment_requirement' | 'status'
  > &
    Partial<BookingDetail>,
): { label: string; tone: DepositBadgeTone } | null {
  const isFull = bookingPaidInFull(booking as BookingDetail);
  const ds = booking.deposit_status ?? null;
  const amount =
    (booking.deposit_amount_pence ?? 0) > 0 ? ` ${formatPence(booking.deposit_amount_pence as number)}` : '';
  if (ds === 'Pending') {
    if (!['Pending', 'Booked', 'Confirmed'].includes(booking.status ?? '')) return null;
    return { label: `${isFull ? 'Payment due' : 'Deposit due'}${amount}`, tone: 'warning' };
  }
  if (ds === 'Charged') return { label: 'Fee charged', tone: 'warning' };
  if (ds === 'Card Held') return { label: 'Card held', tone: 'accent' };
  if (ds === 'Paid' && isFull) return { label: 'Paid in full', tone: 'success' };
  if (ds === 'Refunded') {
    return { label: isFull ? 'Payment refunded' : 'Deposit refunded', tone: 'neutral' };
  }
  return null;
}

/** One line of the "Payments & confirmation" price summary. */
export interface PriceSummaryRow {
  key: string;
  label: string;
  /** Amount in pence, or null when `note` explains why there isn't one. */
  pence: number | null;
  /** Shown in place of an amount (e.g. an unpriced service). */
  note?: string;
  /** Totals and the outstanding balance read louder than the item lines. */
  emphasis?: boolean;
  /** Add-ons sit under their service. */
  indent?: boolean;
}

/**
 * The money breakdown for a booking: each priced item, the booking total, the
 * visit total when this is one line of a multi-service visit, what has been paid
 * (deposit included), and what is outstanding.
 *
 * Returns `[]` when there is nothing to say — an unpriced booking with no
 * deposit and no payments renders no price block at all.
 *
 * Two deliberate choices:
 *
 * 1. **An unpriced service still produces a row**, labelled rather than hidden.
 *    `booking_total_price_pence` is NULL for appointments created by the widget,
 *    the app, or staff booking (backend §5.7), so the total falls back to
 *    variant + add-ons. When the variant carries no price the balance is `null`
 *    and the Take payment sheet asks staff to type an amount. Silently showing
 *    nothing makes that look like a bug; naming it points at the fix.
 * 2. **The deposit is not subtracted on screen.** `amount_paid_pence` already
 *    includes a paid deposit (backend `computeLiveAmountPaidPence`), so showing
 *    both as deductions would double-count. The deposit is informational, and
 *    "Paid so far" only appears when it differs from the deposit alone.
 */
/**
 * What the booking costs, as the summary resolves it: the stored column wins,
 * else variant + add-ons, else the price is genuinely unknown. Mirrors the
 * backend resolver.
 *
 * Exported because "is the total known yet?" decides whether the money block may
 * be trusted at all — see the settling guard in `VisitSummary`.
 */
export function resolveBookingTotalPence(booking: BookingDetail): number | null {
  const addonsTotal = booking.addons_total_price_pence ?? 0;
  const computed = agreedServicePricePence(booking) + addonsTotal;
  if (booking.booking_total_price_pence != null && booking.booking_total_price_pence > 0) {
    return booking.booking_total_price_pence;
  }
  return computed > 0 ? computed : null;
}

export function buildPriceSummary(booking: BookingDetail): PriceSummaryRow[] {
  const rows: PriceSummaryRow[] = [];

  // The price agreed at booking time, else the option's live price (older bookings), as on the web.
  const variantPence = booking.service_price_snapshot_pence ?? booking.service_variant_price_pence ?? null;
  // The service with its option, "Haircut – Short Hair" (LV-3). A booking with no option keeps to the
  // total alone, as before.
  const option = booking.service_variant_name?.trim() || null;
  const serviceLabel = option ? serviceWithOption(booking.service_name_snapshot, option) : null;
  const addons = booking.addons ?? [];

  const visit = booking.visit_payment ?? null;
  /**
   * A multi-service visit lists every service with its own price, from
   * `visit_payment.lines`. Those per-line totals already include each line's
   * add-ons, so this booking's individual add-on rows and its own "Booking
   * total" are suppressed — showing both would read as double-counting.
   */
  const visitLines = visit && visit.booking_count > 1 ? (visit.lines ?? []) : [];
  const useVisitLines = visitLines.length > 1;

  if (useVisitLines) {
    visitLines.forEach((line, idx) => {
      const label =
        line.name?.trim() ||
        // The backend leaves the name null for a non-variant line; for the row
        // on screen we already know it.
        (line.booking_id === booking.id ? serviceLabel : null) ||
        'Service';
      rows.push({
        key: `line-${line.booking_id}-${idx}`,
        label,
        pence: line.total_pence,
        ...(line.total_pence == null ? { note: 'Price not set' } : {}),
      });
    });
  } else {
    if (serviceLabel) {
      rows.push({
        key: 'service',
        label: serviceLabel,
        pence: variantPence,
        ...(variantPence == null ? { note: 'Price not set' } : {}),
      });
    }

    addons.forEach((addon, idx) => {
      rows.push({
        // `id` is optional on the addon snapshot, so fall back to the index —
        // `addon-undefined` would collide across rows.
        key: `addon-${addon.id ?? addon.addon_id ?? idx}`,
        label: addon.addon_name_snapshot,
        pence: addon.price_pence_at_booking,
        indent: true,
      });
    });
  }

  const totalPence = resolveBookingTotalPence(booking);

  // Worth a total row unless it would just repeat the only item line. Note this
  // still shows when add-ons contribute to the total but their individual rows
  // are absent (the summary payload omits `addons`), because "service £40 /
  // total £50" tells staff there is more to the booking than the one line.
  const onlyItemPence = rows.length === 1 ? rows[0].pence : null;
  if (
    !useVisitLines &&
    totalPence != null &&
    !(rows.length === 1 && onlyItemPence === totalPence)
  ) {
    rows.push({ key: 'total', label: 'Booking total', pence: totalPence, emphasis: true });
  }

  if (visit && visit.booking_count > 1) {
    rows.push({
      key: 'visit-total',
      label: `Visit total (${visit.booking_count} services)`,
      pence: visit.total_pence,
      ...(visit.total_pence == null ? { note: 'Not known' } : {}),
      emphasis: true,
    });
  }

  const depositPaid =
    booking.deposit_status === 'Paid' && (booking.deposit_amount_pence ?? 0) > 0
      ? (booking.deposit_amount_pence as number)
      : null;
  if (depositPaid != null) {
    // A full payment is never called a deposit; a gift voucher's part is named (26 Nov 2026).
    const head = bookingPaidInFull(booking) ? 'Paid in full' : 'Deposit paid';
    const voucher = Math.min(Math.max(0, booking.voucher_paid_pence ?? 0), depositPaid);
    const label = voucher <= 0 ? head : voucher >= depositPaid ? `${head} (gift voucher)` : `${head} (part gift voucher)`;
    rows.push({ key: 'deposit', label, pence: depositPaid });
  }

  const amountPaid = booking.amount_paid_pence ?? 0;
  if (amountPaid > 0 && amountPaid !== depositPaid) {
    rows.push({ key: 'paid', label: 'Paid so far', pence: amountPaid });
  }

  const balance = booking.balance_due_pence ?? null;
  const hasMoneyContext = totalPence != null || depositPaid != null || amountPaid > 0;
  // Nothing is due on a booking that will not happen (web, 2026-09-20); what was
  // paid still shows above.
  const nothingOwed = booking.status === 'Cancelled' || booking.status === 'No-Show';
  if (nothingOwed) {
    // no balance row
  } else if (balance != null && balance > 0) {
    rows.push({ key: 'balance', label: 'Outstanding', pence: balance, emphasis: true });
  } else if (balance === 0 && hasMoneyContext) {
    rows.push({ key: 'balance', label: 'Outstanding', pence: 0, emphasis: true });
  } else if (balance == null && hasMoneyContext) {
    rows.push({
      key: 'balance',
      label: 'Outstanding',
      pence: null,
      // Web `payment-display.ts`: the panel says the price is missing, not what
      // to type — "Enter an amount" is the take-payment sheet's instruction.
      note: 'Price not set',
      emphasis: true,
    });
  }

  // No service, no price, no deposit, no payments → `rows` is already empty, so
  // the caller renders no price block at all. An unpriced service deliberately
  // still yields its "Price not set" row (see the note above).
  return rows;
}

/** Inputs for the §3.4 Take-payment button gate. */
export interface TakePaymentGateInput {
  /** `venue.in_person_payments_enabled` from the bootstrap (§6.6). */
  inPersonPaymentsEnabled: boolean;
  /** Venue-level appointments check (`isAppointmentExperience`); the charge route re-guards per booking. */
  isAppointmentVenue: boolean;
  /** Booking lifecycle status ('Cancelled' hides the button; nothing else does). */
  status: string;
  paymentState: BookingPaymentState | null | undefined;
  /** Outstanding balance; null = price unknown → the button still shows and staff enter the amount. */
  balanceDuePence: number | null | undefined;
  /**
   * A deposit is still owed online ('Pending' or 'Failed'). With cards off the sheet can only record,
   * and **Record cash payment** under Deposit actions settles that deposit, so the sheet waits.
   */
  depositOutstanding?: boolean;
}

/**
 * §3.4 rule 2: the button renders ONLY when the venue is enabled, this is an
 * appointments venue, the booking is not cancelled, the state is not paid, and
 * there is (or may be) something left to pay. Otherwise the button does not
 * exist in the tree.
 *
 * **Deliberate deviation from the canonical §3.4 rule 2**, which also excludes
 * `'refunded'`. That is wrong, and the backend's own accounting proves it: a
 * refunded ledger row contributes nothing to `balancePaidPence`, and
 * `deriveBookingPaymentState` only returns `'refunded'` when
 * `hasRefundedRow && amountPaid === 0` — i.e. the booking owes the FULL amount
 * again and `balance_due_pence` has been restored. The charge route would accept
 * a fresh payment.
 *
 * Excluding it stranded the correct-a-mistake flow: take £50, realise it should
 * have been £25, refund, and there is then no way to collect the £25. Not just
 * by card — this gate gates the whole sheet, so cash and external could not be
 * recorded either, leaving money that was genuinely taken absent from the
 * ledger. `'refunded'` now falls through to the balance check, which is
 * server-computed and remains the real guard against collecting twice.
 */
export function canTakeInPersonPayment(input: TakePaymentGateInput): boolean {
  // Not the venue's "Card payments in person" switch (owner, 2026-11-04): recording cash or a payment
  // taken another way is open to every appointment business, and the sheet offers card options only
  // where the switch and Stripe make them work (`cardPresentReady`). `inPersonPaymentsEnabled` only
  // decides whether an owed online deposit holds the button back (below).
  if (!input.isAppointmentVenue) return false;
  if (input.status === 'Cancelled') return false;
  if (input.paymentState === 'paid') return false;
  // Recording here would leave an online deposit owed: the client is still chased for it, and an
  // unaccepted booking is still swept. The web hides "Record a payment" the same way.
  if (input.depositOutstanding && !input.inPersonPaymentsEnabled) return false;
  const balance = input.balanceDuePence ?? null;
  return balance === null || balance > 0;
}

export interface RefundGateInput {
  inPersonPaymentsEnabled: boolean | null | undefined;
  isAppointmentVenue: boolean;
  isAdmin: boolean;
  payments: BookingPaymentRow[] | null | undefined;
  /** The booking is another business's: its till payments are its own to refund. */
  otherBusiness?: boolean;
}

/**
 * Whether to offer "Refund a payment" on the booking detail, beside the ledger
 * it acts on. Sibling of {@link canTakeInPersonPayment}, and deliberately NOT
 * subject to its rules: a refund is most needed exactly where taking a payment
 * is impossible — a settled booking, or a cancelled one.
 *
 * Admin-only, needs a settled row to act on, and off entirely when the venue
 * switch is off — the kill switch is total server-side and refunds 403 with
 * everything else, so offering the action there would only produce an error.
 */
export function canRefundInPerson(input: RefundGateInput): boolean {
  if (!input.isAppointmentVenue) return false;
  if (!input.isAdmin) return false;
  // A card refund goes through Stripe and follows the switch; a recorded cash or other payment can
  // be removed with it off (2026-11-04).
  return refundablePaymentsFor(input.payments, Boolean(input.inPersonPaymentsEnabled), {
    otherBusiness: input.otherBusiness === true,
  }).length > 0;
}

/** Neutral labels for the whole-booking payment state (§5.5). */
export function bookingPaymentStateLabel(state: BookingPaymentState): string {
  switch (state) {
    case 'unpaid':
      return 'Unpaid';
    case 'deposit_paid':
      return 'Deposit paid';
    case 'partially_paid':
      return 'Partially paid';
    case 'paid':
      return 'Paid';
    case 'refunded':
      return 'Refunded';
  }
}

/** Short labels for a ledger row's collection method. */
export function paymentMethodLabel(method: BookingPaymentRow['method']): string {
  switch (method) {
    case 'card_present':
      return 'Card';
    case 'cash':
      return 'Cash';
    case 'external':
      return 'Other';
    case 'online':
      return 'Online';
  }
}

/**
 * Rows the admin Refund action can target: only `succeeded` ledger rows.
 * (The charge route refunds card rows via Stripe and cash/external rows via a
 * direct ledger reversal; a non-succeeded row 409s server-side.)
 */
export function refundablePayments(
  payments: BookingPaymentRow[] | null | undefined,
): BookingPaymentRow[] {
  return (payments ?? []).filter((p) => p.status === 'succeeded');
}

/**
 * Cash, or a payment taken another way, that staff recorded: no money moved through ResNeo. Never a
 * payment the till took (`pos_method`): its cash came out of a drawer and is refunded there.
 */
export function isRecordedPayment(p: Pick<BookingPaymentRow, 'method' | 'pos_method'>): boolean {
  return (p.method === 'cash' || p.method === 'external') && !p.pos_method;
}

/**
 * What may be refunded or removed now: card payments only while the venue's card switch is on, and
 * on another business's booking never a payment its till took, which only it refunds (2026-11-05).
 */
export function refundablePaymentsFor(
  payments: BookingPaymentRow[] | null | undefined,
  cardRefundsAllowed: boolean,
  opts: { otherBusiness?: boolean } = {},
): BookingPaymentRow[] {
  return refundablePayments(payments).filter(
    (p) => (cardRefundsAllowed || isRecordedPayment(p)) && !(opts.otherBusiness && p.pos_method),
  );
}

/**
 * Card rows the venue is still waiting on. `confirmPaymentIntent` resolving is
 * NOT settlement: the `payment_intent.succeeded` webhook writes the paid state
 * (§6.4) and lands a second or three later, so in between the booking still
 * reads "Outstanding" with a live Take payment button beside it.
 *
 * Surfacing these rows is the whole defence against charging a client twice, so
 * they must be visible on the booking itself, not only inside the payment sheet.
 */
export function pendingCardPayments(
  payments: BookingPaymentRow[] | null | undefined,
): BookingPaymentRow[] {
  return (payments ?? []).filter((p) => p.status === 'pending' && p.method === 'card_present');
}

/** Total of the card payments currently in flight (0 when there are none). */
export function pendingCardTotalPence(
  payments: BookingPaymentRow[] | null | undefined,
): number {
  return pendingCardPayments(payments).reduce((sum, p) => sum + p.amount_pence, 0);
}

/**
 * Past this age a `pending` card row is stuck, not in flight: its webhook is not
 * coming (nothing in the app can settle one — see Docs/TAP_TO_PAY.md, "Backend
 * requirements"). ONE window, two uses: the settlement watch stops polling, and
 * the payment sheet stops hard-blocking staff behind it.
 */
export const PENDING_CARD_STALE_MS = 5 * 60_000;

/**
 * How much a `pending` card row should be allowed to interrupt staff:
 *  - `none` — nothing to say. No pending row, or the only ones are attempts this
 *    client watched decline.
 *  - `in_flight` — fresh and unexplained. Worth blocking a second collection for:
 *    this is the case where taking another payment double-charges the client.
 *  - `stale` — older than {@link PENDING_CARD_STALE_MS}. Informational ONLY: the
 *    webhook is not coming, so continuing to hard-gate the sheet would strand the
 *    venue with no way to take money at all.
 */
export type PendingCardVerdict = 'none' | 'in_flight' | 'stale';

export interface PendingCardState {
  verdict: PendingCardVerdict;
  /** The rows behind the verdict (empty when `none`). */
  rows: BookingPaymentRow[];
  totalPence: number;
}

/**
 * The pending-card verdict for a booking.
 *
 * Takes `nowMs` instead of reading the clock, the same discipline
 * `settlement-watch.ts` follows: `Date.now()` during render is impure
 * (`react-hooks/purity`), so callers pass a clock they read in an effect. A
 * `nowMs` of 0 means "not read yet" and is treated as in flight — warning for a
 * few extra seconds costs nothing; missing a warning costs a double charge.
 */
export function pendingCardState(args: {
  payments: BookingPaymentRow[] | null | undefined;
  nowMs: number;
  /** Defaults to what this client has seen fail; passed explicitly in tests. */
  knownFailed?: readonly FailedCardAttempt[];
}): PendingCardState {
  const known = args.knownFailed ?? failedCardAttempts();
  const rows = pendingCardPayments(args.payments).filter(
    (row) => !isKnownFailedCardRow(row, known),
  );
  if (rows.length === 0) return { verdict: 'none', rows: [], totalPence: 0 };

  const totalPence = rows.reduce((sum, row) => sum + row.amount_pence, 0);
  const newestMs = rows.reduce((newest, row) => {
    const at = Date.parse(row.created_at);
    return Number.isNaN(at) ? newest : Math.max(newest, at);
  }, 0);
  // No usable timestamp is treated as in flight, for the same reason as nowMs 0.
  const stale = args.nowMs > 0 && newestMs > 0 && args.nowMs - newestMs > PENDING_CARD_STALE_MS;
  return { verdict: stale ? 'stale' : 'in_flight', rows, totalPence };
}

/**
 * The charge route's zod cap on a staff-entered `amount_pence`
 * (`MAX_IN_PERSON_PENCE` in `charge/route.ts`). Anything above it fails schema
 * parse and returns a bare `{ error: 'Invalid request' }` 400 — which, on the
 * unknown-price appointment where staff MUST type the amount, is exactly the
 * screen a plausible £1,200 package lands on. Mirrored here so the sheet can say
 * what is actually wrong.
 */
export const MAX_IN_PERSON_PENCE = 100_000;

/**
 * PAY-A-F19 (owner, 2026-11-08): taking the whole balance (no typed amount) above the cap is not
 * refused, because a real package can cost more than 1,000. It is confirmed first, once the card
 * is read, so a large charge never goes through on one tap. A typed amount above the cap stays
 * refused by {@link checkChargeAmount}.
 */
export function wholeBalanceChargeNeedsConfirm(
  typedAmountPence: number | null | undefined,
  chargePence: number | null | undefined,
): boolean {
  return typedAmountPence == null && chargePence != null && chargePence > MAX_IN_PERSON_PENCE;
}

/** "Charge £1,240.00 to the card ending 4242?", in the business's currency. */
export function largeChargeQuestion(amountPence: number, last4: string | null | undefined): string {
  const amount = formatPence(amountPence);
  const digits = last4?.trim();
  return digits ? `Charge ${amount} to the card ending ${digits}?` : `Charge ${amount} to this card?`;
}

/** Verdict on the amount staff typed into the Take payment sheet. */
export interface ChargeAmountCheck {
  /** Send as `amount_pence`; null means omit it and let the server take the full balance. */
  amountPence: number | null;
  /** False blocks every collect button (card and cash alike). */
  valid: boolean;
  /** Inline message under the field; null when there is nothing to say. */
  error: string | null;
}

/**
 * Validate a typed pounds amount against the balance and the route's cap.
 *
 * The reason this is stricter than "is it a positive number": the charge route
 * silently clamps with `Math.min(input.amount_pence ?? balance, balance)`, so
 * £100 entered against a £30 balance charges £30 and says nothing. On the cash
 * path that is a till-reconciliation bug — staff take £50 in notes and the
 * ledger records £30. Blocking is the only treatment that makes it impossible to
 * walk into the clamp unaware, and it costs nothing: the staff member simply
 * corrects the figure to what the ledger can actually hold.
 */
export function checkChargeAmount(
  rawInput: string,
  balanceDuePence: number | null | undefined,
): ChargeAmountCheck {
  const balance = balanceDuePence ?? null;
  const balanceKnown = balance != null && balance > 0;
  const trimmed = rawInput.trim();

  if (trimmed === '') {
    // Known balance: blank means "all of it", which is what omitting
    // amount_pence asks the server for. Unknown balance: an amount is required,
    // but an untouched field is not worth shouting about — the buttons are
    // simply disabled until one is typed.
    return { amountPence: null, valid: balanceKnown, error: null };
  }

  const parsed = parsePoundsToPence(trimmed);
  if (parsed == null) {
    return { amountPence: null, valid: false, error: 'Enter a valid amount.' };
  }
  if (parsed <= 0) {
    return { amountPence: null, valid: false, error: 'Enter an amount greater than zero.' };
  }

  if (balanceKnown && parsed > balance) {
    return {
      amountPence: null,
      valid: false,
      error: `That is more than the ${formatPence(balance)} outstanding. Enter ${formatPence(balance)} or less.`,
    };
  }

  if (parsed > MAX_IN_PERSON_PENCE) {
    // Taking the whole balance is exempt: the cap only applies to a supplied
    // amount_pence, so omitting it lets the server charge the balance it
    // resolved itself. A genuine £1,200 package therefore still collects in one
    // go, while a typo on an unknown-price booking is still caught.
    if (balanceKnown && parsed === balance) {
      return { amountPence: null, valid: true, error: null };
    }
    return {
      amountPence: null,
      valid: false,
      error: `The most you can take in one payment is ${formatPence(MAX_IN_PERSON_PENCE)}. Take the rest as a second payment.`,
    };
  }

  return { amountPence: parsed, valid: true, error: null };
}

/**
 * What is still owed after collecting `collectedPence` against `balancePence`.
 * Null when either is unknown, so the success screen stays silent rather than
 * guessing at a figure staff might read out to the client.
 */
export function remainingAfterPayment(
  balancePence: number | null | undefined,
  collectedPence: number | null | undefined,
): number | null {
  if (balancePence == null || collectedPence == null) return null;
  return Math.max(balancePence - collectedPence, 0);
}

/** How a ledger row's status should read to staff. */
const PAYMENT_STATUS_LABEL: Record<BookingPaymentRow['status'], string> = {
  pending: 'Processing',
  succeeded: 'Collected',
  failed: 'Failed',
  refunded: 'Refunded',
};

/** One line of the booking's payment history. */
export interface PaymentHistoryRow {
  key: string;
  pence: number;
  methodLabel: string;
  statusLabel: string;
  /** Drives the status colour: settled, in flight, or a problem. */
  tone: 'default' | 'muted' | 'warning' | 'danger';
  /** ISO timestamp for the caller to format. */
  createdAt: string;
  /** §5.7 note when the row was collected on a sibling service of the visit. */
  note: string | null;
}

/**
 * The ledger as staff need to read it at end of day: every row, newest first,
 * with its amount, method, status and date.
 *
 * `failed` and `pending` rows are deliberately included. They are the only
 * in-app trace of a card attempt that went wrong, and hiding them is what left
 * a booking looking simply unpaid after a tap that did charge the client.
 * `payments[]` is VISIT-wide, so rows anchored elsewhere carry the §5.7 note.
 */
export function buildPaymentHistory(
  payments: BookingPaymentRow[] | null | undefined,
  openedBookingId: string,
): PaymentHistoryRow[] {
  const tones: Record<BookingPaymentRow['status'], PaymentHistoryRow['tone']> = {
    pending: 'warning',
    succeeded: 'default',
    failed: 'danger',
    refunded: 'muted',
  };
  return [...(payments ?? [])]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((p) => ({
      key: p.id,
      // A till payment refunded in full carries what is left, nothing: say what came back (web 2026-11-05).
      pence: p.status === 'refunded' && (p.pos_refunded_pence ?? 0) > 0 ? p.pos_refunded_pence! : p.amount_pence,
      methodLabel: paymentMethodLabel(p.method),
      // A recorded payment taken back off the booking moved no money through ResNeo (2026-11-04).
      statusLabel: isRecordedPayment(p) && p.status === 'refunded' ? 'Removed' : PAYMENT_STATUS_LABEL[p.status],
      tone: tones[p.status],
      createdAt: p.created_at,
      // The payment's own note ("Card machine") as well as where in the visit it was collected.
      note: [p.note?.trim() || null, otherVisitLineNote(p, openedBookingId)].filter(Boolean).join(' · ') || null,
    }));
}

/**
 * §5.7 — `payments[]` is VISIT-wide, so a row listed under this booking may
 * have been collected on a different service of the same visit. Staff need to
 * see which, because the amount and the service on screen won't match up.
 *
 * Returns null for a row anchored to the booking on screen (the normal case)
 * and for older payloads that omit `booking_id`.
 */
export function otherVisitLineNote(
  payment: BookingPaymentRow,
  openedBookingId: string,
): string | null {
  if (!payment.booking_id || payment.booking_id === openedBookingId) return null;
  return 'Collected on another service in this visit';
}

/**
 * §5.7 — the one-line "this covers the whole visit" note for the Take payment
 * sheet, or null when there is nothing extra to say.
 *
 * A multi-service visit is several bookings settled in ONE collection, so the
 * balance on screen is bigger than the opened service's price. Without this,
 * staff opening a £30 service and seeing "£90.00 due" have no way to tell
 * whether that is right. Returns null for a standalone appointment (count 0 or
 * 1) so the common case stays uncluttered.
 */
export function visitPaymentNote(
  visit: VisitPayment | null | undefined,
): string | null {
  const count = visit?.booking_count ?? 0;
  if (count < 2) return null;
  return `Covers all ${count} services in this visit`;
}
