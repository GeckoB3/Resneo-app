/**
 * The billing lock on a business's changes (SVC-F1, web parity with
 * `src/components/providers/VenueBillingLockProvider.tsx` and `src/lib/billing/venue-billing-lock.ts`).
 *
 * GET /api/venue says `billing_lock`: `past_due` when a payment failed, `ended` when the plan has
 * ended with no paid time left, null otherwise. The server refuses changes either way (403
 * VENUE_PAST_DUE / VENUE_SUBSCRIPTION_EXPIRED); the editors say so up front and turn off add and
 * save, so nobody fills in a form only to fail on save. The words match the web's.
 */
import type { VenueBootstrap } from '@/types/venue';

export type VenueBillingLock = 'past_due' | 'ended';

export interface VenueBillingLockView {
  lock: VenueBillingLock | null;
  /** May sort the plan out here (opens Plan); anyone else asks an admin. */
  canFix: boolean;
}

/** The lock from the bootstrap. Unknown values (a newer server) and older servers read as unlocked. */
export function billingLockOf(venue: VenueBootstrap | null | undefined): VenueBillingLockView {
  const raw = venue?.billing_lock;
  const lock: VenueBillingLock | null = raw === 'past_due' || raw === 'ended' ? raw : null;
  const canFix = venue?.current_user_role === 'admin' && venue?.current_user_billing_payouts_admins !== false;
  return { lock, canFix };
}

/** One line for a screen whose changes the lock refuses (the web's `billingLockNoticeText`). */
export function billingLockNoticeText(lock: VenueBillingLock): string {
  return lock === 'past_due'
    ? 'Your last payment did not go through, so changes here are paused until the payment method is updated.'
    : 'Your subscription has ended, so you can look around here but changes are paused until you resubscribe.';
}

/** Beside a turned-off Save. */
export function billingLockSaveText(lock: VenueBillingLock): string {
  return lock === 'past_due'
    ? 'Saving is paused until the payment method is updated.'
    : 'Saving is paused until you resubscribe.';
}

/** The button that sorts it out, for someone who can. */
export function billingLockActionLabel(lock: VenueBillingLock): string {
  return lock === 'past_due' ? 'Update billing' : 'Resubscribe';
}

export const BILLING_LOCK_ASK_ADMIN = 'Ask an admin to sort out the plan.';
