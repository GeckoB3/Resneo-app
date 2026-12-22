import { queryKeys } from '@/lib/queries/keys';
import { queryClient } from '@/lib/queries/queryClient';
import type { VenueBootstrap } from '@/types/venue';

/**
 * "Stripe is not ready to take cards for your business yet" (UX audit MO-6). The server says it twice: `card_present_block: 'stripe_not_ready'` on the business, and
 * `code: 'STRIPE_NOT_READY'` when a card payment is started all the same (Stripe can switch charges
 * off between one read and the next).
 */

/** The web's sentence for the team (`inPersonRefusalMessage('stripe_not_ready', null)`). Change both together. */
export const CARDS_NOT_READY_STAFF =
  'Stripe is not ready to take cards for your business yet. An admin can see what it needs in Settings, then Payments. You can still record cash or another payment.';

/** The business has started with Stripe and Stripe cannot take cards for it yet. An older server says nothing. */
export function cardsWaitOnStripe(venue: Pick<VenueBootstrap, 'card_present_block'> | null | undefined): boolean {
  return venue?.card_present_block === 'stripe_not_ready';
}

/**
 * After a card payment was refused because Stripe is not ready, read the business again, so every
 * card button stops being offered instead of failing with the next client waiting.
 */
export function refreshWhenCardsNotReady(error: unknown): void {
  const code = (error as { body?: { code?: unknown } | null } | null | undefined)?.body?.code;
  if (code === 'STRIPE_NOT_READY') void queryClient.invalidateQueries({ queryKey: queryKeys.venue.all() });
}
