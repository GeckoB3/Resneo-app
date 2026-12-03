import { useVenueToday } from '@/lib/dates/use-venue-today';
import { useChargesOffWarning } from '@/lib/queries/useChargesOffWarning';
import { useClientErasureRequests } from '@/lib/queries/useClientErasureRequests';
import { useCloseTheDay } from '@/lib/queries/useCloseTheDay';
import { useDepositsWaiting } from '@/lib/queries/useDepositsWaiting';
import { useFeesToCharge } from '@/lib/queries/useFeesToCharge';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useWaitingForCardCount } from '@/lib/queries/useWaitingForCardCount';
import { needsAttentionCount } from '@/lib/today/needs-attention';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * The needs-attention count for the Calendar's sun icon and the More tab (AP-6), read through the
 * SAME hooks and cache keys as Today's cards, with the same role gates (fees, erasure requests and
 * the Stripe warning are admins' only), so a figure Today has read costs no new request and the
 * badge and the cards always agree. Close the day is read without a poll of its own.
 */
export function useNeedsAttentionCount(): number {
  const { venue } = useVenueContext();
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const today = useVenueToday(venue?.timezone ?? 'Europe/London');
  const closeTheDay = useCloseTheDay(null, true, { poll: false });
  const fees = useFeesToCharge(isAdmin);
  const erasure = useClientErasureRequests(null, { enabled: isAdmin });
  const chargesOff = useChargesOffWarning(isAdmin);
  const waitingForCard = useWaitingForCardCount(today);
  const deposits = useDepositsWaiting();
  return needsAttentionCount({
    closeTheDay: closeTheDay.isError ? null : closeTheDay.data,
    feesToCharge: isAdmin ? fees.data : null,
    erasureRequests: isAdmin ? (erasure.data?.requests.length ?? 0) : 0,
    chargesOffWarning: isAdmin && !!chargesOff.data,
    waitingForCard,
    depositsWaiting: deposits.isError ? null : deposits.data,
  });
}
