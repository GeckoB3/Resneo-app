// GENERATED from the web's src/lib/shared-rules/appointment-charge.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates appointment-charge.sha256
// here, which appointment-charge.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * What an appointment service asks for online at booking: a deposit, the full price, or a card
 * hold's no-show fee (Docs/codebase-health-plan.md §2.5). One rule for the web and the app: this
 * file imports nothing and is copied to the app as it stands by `npm run copy:shared`, so the app's
 * quote fallback and service editors work the charge out exactly as the server does. Keep it free
 * of imports; `src/lib/appointments/appointment-service-payment.ts` re-exports it for the web.
 */

/** A service's payment mode (the `class_payment_requirement` enum). */
export type AppointmentPaymentRequirement = 'none' | 'deposit' | 'full_payment' | 'card_hold';

/** Fields sufficient to compute online charge (e.g. catalog offer or merged service). */
export interface AppointmentChargeFields {
  /** The price booked: the option's, or the person's own, already merged in. */
  price_pence?: number | null;
  /** The deposit, or a card hold's fixed no-show fee. */
  deposit_pence?: number | null;
  payment_requirement?: string | null;
  /** A card hold's fee as a whole percent (1 to 100) of the price plus add-ons; null for a fixed fee. */
  card_hold_fee_percent?: number | null;
}

export type AppointmentOnlineCharge =
  | { amountPence: number; chargeLabel: 'deposit' | 'full_payment' | 'card_hold' }
  | null;

/**
 * The smallest percentage fee worth holding a card for, in minor units: a card cannot be charged
 * much less (Stripe's floor is 30p, 50 euro cents), so a smaller result takes no hold (PF4).
 */
export const CARD_HOLD_PERCENT_MIN_FEE_MINOR = 50;

/** A usable percentage (1 to 100), or null for a fixed fee. */
export function cardHoldFeePercentOf(svc: { card_hold_fee_percent?: number | null } | null | undefined): number | null {
  const p = svc?.card_hold_fee_percent;
  return typeof p === 'number' && Number.isFinite(p) && p >= 1 && p <= 100 ? Math.round(p) : null;
}

/**
 * The no-show fee a card hold service takes for this booking, in minor units, or 0 when none
 * (Docs/card-hold-percentage-fee-plan.md). A percentage is of the price booked (the option's or the
 * person's own, already merged into `price_pence`) plus the add-ons chosen, rounded to the penny;
 * under {@link CARD_HOLD_PERCENT_MIN_FEE_MINOR} it is 0. Otherwise the fixed fee, add-ons left out.
 */
export function cardHoldFeeFor(svc: AppointmentChargeFields, addonsTotalPence = 0): number {
  const percent = cardHoldFeePercentOf(svc);
  if (percent == null) return Math.max(0, svc.deposit_pence ?? 0);
  const base = Math.max(0, svc.price_pence ?? 0) + Math.max(0, addonsTotalPence);
  const fee = Math.round((base * percent) / 100);
  return fee >= CARD_HOLD_PERCENT_MIN_FEE_MINOR ? fee : 0;
}

/**
 * Effective payment mode for a service row (handles pre-migration rows that only had deposit_pence).
 *
 * `'card_hold'` is honoured only when set explicitly (design doc §6.3): the legacy
 * `deposit_pence > 0` inference below always yields `'deposit'`, so a pre-migration row can
 * never resolve to a card hold the venue did not configure.
 */
export function resolveAppointmentPaymentRequirement(
  svc: Pick<AppointmentChargeFields, 'payment_requirement' | 'deposit_pence'>,
): AppointmentPaymentRequirement {
  const raw = svc.payment_requirement;
  if (raw === 'deposit' || raw === 'full_payment' || raw === 'none' || raw === 'card_hold') return raw;
  if (svc.deposit_pence != null && svc.deposit_pence > 0) return 'deposit';
  return 'none';
}

/**
 * Card-hold fee resolution shared by both charge resolvers: a fixed fee (the variant- and
 * person-adjusted `deposit_pence`, add-ons left out) or a percentage of the price plus add-ons
 * ({@link cardHoldFeeFor}). Zero-fee safety (design doc §6.3): a resolved fee <= 0 degrades to
 * `'none'` with a warning, because inserting a hold with fee 0 would violate the hold table CHECK.
 */
function resolveCardHoldCharge(svc: AppointmentChargeFields, addonsTotalPence = 0): AppointmentOnlineCharge {
  const fee = cardHoldFeeFor(svc, addonsTotalPence);
  if (fee <= 0) {
    console.warn('[appointment-service-payment] card_hold configured with fee <= 0; treating as none');
    return null;
  }
  return { amountPence: fee, chargeLabel: 'card_hold' };
}

/**
 * Amount to collect online at booking for this service (after venue + practitioner merge).
 *
 * `chargeLabel: 'card_hold'` means no money is due at booking: `amountPence` is the no-show
 * fee to authorise for a later off-session charge. Callers must branch on the label.
 */
export function resolveAppointmentServiceOnlineCharge(svc: AppointmentChargeFields): AppointmentOnlineCharge {
  const req = resolveAppointmentPaymentRequirement(svc);
  const price = svc.price_pence ?? 0;
  const dep = svc.deposit_pence ?? 0;
  if (req === 'none') return null;
  if (req === 'full_payment') {
    if (price <= 0) return null;
    return { amountPence: price, chargeLabel: 'full_payment' };
  }
  if (req === 'card_hold') return resolveCardHoldCharge(svc);
  if (dep <= 0) return null;
  return { amountPence: dep, chargeLabel: 'deposit' };
}

/**
 * Compute the online charge when add-ons are part of the booking.
 *
 * Policy (matches Fresha): add-on prices roll into a `full_payment` charge, but
 * the deposit stays at the service+variant deposit (add-ons are paid at the
 * venue). A fixed card-hold fee follows the deposit rule (add-ons left out); a percentage fee is of
 * the price plus add-ons (Docs/card-hold-percentage-fee-plan.md).
 * Pass `svc` as the **base + variant** service (no addon price folded in);
 * pass the explicit `addons_total_price_pence`.
 */
export function resolveAppointmentServiceOnlineChargeWithAddons(params: {
  svc: AppointmentChargeFields;
  addons_total_price_pence: number;
}): AppointmentOnlineCharge {
  const { svc, addons_total_price_pence } = params;
  const req = resolveAppointmentPaymentRequirement(svc);
  if (req === 'none') return null;
  if (req === 'full_payment') {
    const total = (svc.price_pence ?? 0) + Math.max(0, addons_total_price_pence);
    if (total <= 0) return null;
    return { amountPence: total, chargeLabel: 'full_payment' };
  }
  // Card hold: a fixed fee leaves add-ons out; a percentage includes them (PF2).
  if (req === 'card_hold') return resolveCardHoldCharge(svc, addons_total_price_pence);
  // Deposit: stays on the base+variant deposit; add-ons are not deposit-eligible.
  const dep = svc.deposit_pence ?? 0;
  if (dep <= 0) return null;
  return { amountPence: dep, chargeLabel: 'deposit' };
}
