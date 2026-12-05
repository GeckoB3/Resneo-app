/**
 * What a service asks for online at booking time.
 *
 * The rules are the web's own: `lib/shared-rules/appointment-charge.ts` is copied from the web by
 * its `npm run copy:shared` (web codebase health plan §2.5), so this fallback for an older server
 * (the quote answers first, `booking-quote.ts`) works the charge out exactly as the server does.
 * The app previously had no equivalent and read `deposit_pence` directly wherever it needed to
 * know whether money was owed, which quietly excluded `full_payment` services: they carry their
 * amount in `price_pence`, so `deposit_pence > 0` is false for them and the staff "Require
 * deposit" control never appeared.
 *
 * `chargeLabel: 'card_hold'` means NO money is due at booking: `amountPence` is
 * the no-show fee to authorise later. Callers must branch on the label rather
 * than treating every non-null result as a charge.
 */

import {
  cardHoldFeeFor,
  resolveAppointmentPaymentRequirement,
  resolveAppointmentServiceOnlineCharge as resolveServiceCharge,
  resolveAppointmentServiceOnlineChargeWithAddons,
  type AppointmentChargeFields,
  type AppointmentOnlineCharge,
  type AppointmentPaymentRequirement,
} from '@/lib/shared-rules/appointment-charge';

export { resolveAppointmentPaymentRequirement };
export type { AppointmentChargeFields, AppointmentOnlineCharge, AppointmentPaymentRequirement };

/** One segment's resolved charge, as stamped on a `MultiServiceSegment`. */
export interface SegmentCharge {
  chargePence?: number | null;
  chargeLabel?: string | null;
}

/**
 * Amount to collect online at booking for this service (the web's
 * `resolveAppointmentServiceOnlineCharge`). `addonsTotalPence` counts only towards a card hold set
 * as a percentage (of the price plus add-ons); a deposit and a fixed fee leave add-ons out, and this
 * function never adds them to a full payment (see {@link multiServiceSegmentCharge}).
 */
export function resolveAppointmentServiceOnlineCharge(
  svc: AppointmentChargeFields,
  addonsTotalPence = 0,
): AppointmentOnlineCharge {
  if (resolveAppointmentPaymentRequirement(svc) === 'card_hold') {
    // The web's card hold rule without its log line: a percentage under the minimum, or a fixed
    // fee of 0, is no charge at all (a hold with fee 0 would break the hold table's CHECK).
    const holdFee = cardHoldFeeFor(svc, addonsTotalPence);
    return holdFee > 0 ? { amountPence: holdFee, chargeLabel: 'card_hold' } : null;
  }
  return resolveServiceCharge(svc);
}

/**
 * The charge fields to stamp on a `MultiServiceSegment`: the server's
 * `resolveAppointmentServiceOnlineChargeWithAddons`. Add-on price rolls into a `full_payment`
 * charge, but a deposit stays at the service+variant amount (add-ons are paid at the venue). A
 * fixed card-hold fee leaves add-ons out too; a card hold set as a percentage is of the price plus
 * add-ons (web plan PF2). Pass the base+variant service, and the add-on total separately.
 */
export function multiServiceSegmentCharge(
  svc: AppointmentChargeFields,
  addonsTotalPricePence: number,
): { chargePence: number | null; chargeLabel: 'deposit' | 'full_payment' | 'card_hold' | null } {
  const charge =
    resolveAppointmentPaymentRequirement(svc) === 'card_hold'
      ? resolveAppointmentServiceOnlineCharge(svc, addonsTotalPricePence)
      : resolveAppointmentServiceOnlineChargeWithAddons({ svc, addons_total_price_pence: addonsTotalPricePence });
  if (!charge) return { chargePence: null, chargeLabel: null };
  return { chargePence: charge.amountPence, chargeLabel: charge.chargeLabel };
}

/**
 * The chargeable (money-now) total across a multi-service visit, and the label
 * to describe it with.
 *
 * Card-hold fees are deliberately excluded: no money is due at booking for
 * them, and they carry their own separate staff toggle. The label follows the
 * web's `singleDetailsChargeLabel` rule, so a chain reads as 'full_payment'
 * only when every chargeable segment is pay-in-full.
 */
/**
 * The no-show fee a visit would authorise, summed across its `card_hold`
 * segments.
 *
 * The mirror image of {@link resolveVisitChargeTotal}, which deliberately drops
 * these: no money is due at booking for a hold, so it must not join the "pay
 * now" total, but it still needs its own staff toggle. A single service can
 * only ever be one or the other, so this is zero for everything except a mixed
 * or all-hold visit.
 */
export function resolveVisitCardHoldTotal(segments: SegmentCharge[]): number {
  return segments.reduce(
    (sum, s) => (s.chargeLabel === 'card_hold' ? sum + (s.chargePence ?? 0) : sum),
    0,
  );
}

export function resolveVisitChargeTotal(segments: SegmentCharge[]): {
  amountPence: number;
  chargeLabel: 'deposit' | 'full_payment';
} {
  // Only services that take money now decide the word: a free service beside a pay-in-full one
  // read "deposit" (seen on a visit across businesses, 2026-11-04).
  const chargeable = segments.filter((s) => s.chargeLabel !== 'card_hold' && (s.chargePence ?? 0) > 0);
  const amountPence = chargeable.reduce((sum, s) => sum + (s.chargePence ?? 0), 0);
  const allFullPayment =
    chargeable.length > 0 && chargeable.every((s) => s.chargeLabel === 'full_payment');
  return { amountPence, chargeLabel: allFullPayment ? 'full_payment' : 'deposit' };
}
