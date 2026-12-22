import type { StripeConnectStatus } from '@/lib/queries/useBillingStatus';

/**
 * What the Stripe payments card says at each state (UX audit MO-7, MO-9): word for word the web's
 * `src/lib/stripe/connect-copy.ts`. Change both together.
 */

/** Stripe's own fee, said wherever Stripe is connected and wherever cards are switched on (MO-9). */
export const STRIPE_FEE_LINE = 'Stripe charges a small fee on each card payment, and ResNeo takes nothing.';
export const STRIPE_PRICES_LINK_LABEL = "See Stripe's prices";
/** Stripe sends each visitor to their own country's prices from here. */
export const STRIPE_PRICES_URL = 'https://stripe.com/pricing';

/** Shown when the account exists but Stripe has not switched charges on (MO-6). */
export const STRIPE_CARDS_NOT_READY = 'Stripe needs a few more details before you can take cards.';
export const FINISH_STRIPE_LABEL = 'Finish Stripe set-up';

export const CARRY_ON_WITH_STRIPE_LABEL = 'Carry on with Stripe';
export const PAYOUTS_HELD_TITLE = 'Stripe is not sending money to your bank yet';
export const PAYOUTS_HELD_BODY =
  'You can take cards. Stripe keeps the money safe in your Stripe account and pays it out once its checks are done. Your Stripe dashboard says what it is waiting for.';

export const CONNECT_STRIPE_INTRO =
  "Connect your Stripe account to take cards. It takes about ten minutes. You'll need your bank details and some photo ID.";

/**
 * `unsure` is this app's own: a server from before 21 Dec 2026 says only that the details were sent
 * and charges are off, which is Stripe checking them or Stripe asking for more. Nobody is told they
 * have to verify something, nor that there is nothing to do.
 */
export type StripeCardState = 'ready' | 'checking' | 'needs_details' | 'unsure';

export interface StripeCardStatus {
  state: StripeCardState;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  /** Null when the server does not say. */
  payoutsEnabled: boolean | null;
  needsBy: string | null;
  stopped: boolean;
}

export function stripeCardStatus(raw: StripeConnectStatus): StripeCardStatus {
  const chargesEnabled = raw.charges_enabled === true;
  const detailsSubmitted = raw.details_submitted === true;
  return {
    state: raw.state ?? (!detailsSubmitted ? 'needs_details' : chargesEnabled ? 'ready' : 'unsure'),
    chargesEnabled,
    detailsSubmitted,
    payoutsEnabled: raw.payouts_enabled ?? null,
    needsBy: raw.needs_by ?? null,
    stopped: raw.stopped === true,
  };
}

/** "12 January". */
function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

export interface StripeStateCopy {
  /** The word or two on the card's badge. */
  badge: string;
  tone: 'success' | 'warning' | 'neutral';
  title: string;
  body: string;
}

export function stripeStateCopy(status: StripeCardStatus): StripeStateCopy {
  if (status.stopped) {
    return {
      badge: 'Stopped',
      tone: 'warning',
      title: 'Stripe has stopped this account',
      body: 'You cannot take cards at the moment. Stripe can tell you why and what to do next: open your Stripe dashboard, or check your email from Stripe.',
    };
  }
  switch (status.state) {
    case 'ready':
      return {
        badge: 'Active',
        tone: 'success',
        ...(status.payoutsEnabled
          ? {
              title: "You're ready to take cards and get paid",
              body: 'Card payments go straight to your own Stripe account, and Stripe pays them into your bank.',
            }
          : { title: "You're ready to take cards", body: 'Card payments go straight to your own Stripe account.' }),
      };
    case 'checking':
      return {
        badge: 'Checking',
        tone: 'neutral',
        title: 'Stripe is checking your details',
        body: 'Nothing for you to do. It usually takes up to two working days, and Stripe emails you if it needs anything else.',
      };
    case 'unsure':
      return {
        badge: 'Checking',
        tone: 'neutral',
        title: 'Stripe is checking your details',
        body: 'It usually takes up to two working days. Stripe emails you if it needs anything else, or you can look now.',
      };
    case 'needs_details': {
      if (!status.detailsSubmitted) {
        return {
          badge: 'Not finished',
          tone: 'warning',
          title: 'Stripe needs something from you',
          body: "You've started, but Stripe doesn't have everything yet. Carry on where you left off. Have your bank details and some photo ID to hand.",
        };
      }
      const by = status.needsBy ? ` by ${dayLabel(status.needsBy)}` : '';
      return {
        badge: 'Needs you',
        tone: 'warning',
        title: 'Stripe needs something from you',
        body: status.chargesEnabled
          ? `You can take cards for now. Stripe wants a few more details${by}, so your payments don't stop.`
          : `Stripe wants a few more details${by} before you can take cards. The button takes you straight to what it's asking for.`,
      };
    }
  }
}

/** The owner can do something about it on Stripe's own set-up pages. */
export function canCarryOnWithStripe(status: StripeCardStatus): boolean {
  return !status.stopped && (status.state === 'needs_details' || status.state === 'unsure');
}
