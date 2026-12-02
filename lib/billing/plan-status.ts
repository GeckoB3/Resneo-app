import type { PlanStatus } from '@/lib/queries/useBillingStatus';

export type PlanStatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'brand';

/** The short badge for a plan status, on the Plan screen (moved from `manage/plan.tsx`). */
export function planStatusLabel(status: PlanStatus): { label: string; tone: PlanStatusTone } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'trialing':
      return { label: 'Trial', tone: 'brand' };
    case 'past_due':
      return { label: 'Payment due', tone: 'danger' };
    case 'cancelling':
      return { label: 'Cancelling', tone: 'warning' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'danger' };
    case 'incomplete':
      return { label: 'Incomplete', tone: 'warning' };
    default:
      return { label: 'Unknown', tone: 'neutral' };
  }
}

/**
 * One plain sentence for the More tab's billing warning. It printed the raw status, so an owner
 * read "Your plan is past_due" (AP-3, review 2 Dec 2026).
 */
export function planStatusWarning(status: PlanStatus): string {
  switch (status) {
    case 'past_due':
      return "Your last payment didn't go through. Tap to update your card.";
    case 'cancelling':
      return 'Your plan is set to end. Tap to keep it running.';
    case 'cancelled':
      return 'Your plan has ended. Tap to start it again.';
    case 'incomplete':
      return "Your plan isn't set up yet. Tap to finish setting up billing.";
    case 'trialing':
      return 'You are on a free trial. Tap to manage billing.';
    case 'active':
      return 'Your plan is active. Tap to manage billing.';
    default:
      return 'Tap to manage billing.';
  }
}
