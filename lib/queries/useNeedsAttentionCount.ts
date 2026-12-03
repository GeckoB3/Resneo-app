import { useEffect } from 'react';

import { useVenueToday } from '@/lib/dates/use-venue-today';
import { useChargesOffWarning } from '@/lib/queries/useChargesOffWarning';
import { useClientErasureRequests } from '@/lib/queries/useClientErasureRequests';
import { useDepositsWaiting } from '@/lib/queries/useDepositsWaiting';
import { useFeesToCharge } from '@/lib/queries/useFeesToCharge';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useWaitingForCardCount } from '@/lib/queries/useWaitingForCardCount';
import {
  cardsNotice,
  chargesOffNotice,
  depositsNotice,
  erasureNotice,
  feesNotice,
  useDismissedNotices,
  type NoticeKind,
  type NoticeSnapshot,
} from '@/lib/today/dismissed-notices';
import { needsAttentionCount } from '@/lib/today/needs-attention';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * The needs-attention count for the Calendar's sun icon and the More tab (AP-6), read through the
 * SAME hooks and cache keys as Today's cards, with the same role gates (fees, erasure requests and
 * the Stripe warning are admins' only), so a figure Today has read costs no new request and the
 * badge and the cards always agree. A notice someone dismissed on Today counts nothing; one that
 * has emptied forgets its dismissal here, as this hook is mounted wherever the badge shows.
 */
export function useNeedsAttentionCount(): number {
  const { venue } = useVenueContext();
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const today = useVenueToday(venue?.timezone ?? 'Europe/London');
  const fees = useFeesToCharge(isAdmin);
  const erasure = useClientErasureRequests(null, { enabled: isAdmin });
  const chargesOff = useChargesOffWarning(isAdmin);
  const waitingForCard = useWaitingForCardCount(today);
  const deposits = useDepositsWaiting();
  const { ready, isDismissed, forget } = useDismissedNotices();

  const notices: Record<NoticeKind, { now: NoticeSnapshot | null; loaded: boolean }> = {
    fees: { now: isAdmin ? feesNotice(fees.data) : null, loaded: isAdmin && fees.isSuccess },
    erasure: { now: isAdmin ? erasureNotice(erasure.data?.requests) : null, loaded: isAdmin && erasure.isSuccess },
    chargesOff: { now: isAdmin ? chargesOffNotice(chargesOff.data) : null, loaded: isAdmin && chargesOff.isSuccess },
    cards: { now: cardsNotice(waitingForCard), loaded: waitingForCard.available },
    deposits: { now: depositsNotice(deposits.data), loaded: deposits.isSuccess },
  };
  // Notices that have emptied (their read succeeded with nothing waiting): forget the dismissal.
  const emptied = (Object.keys(notices) as NoticeKind[]).filter((k) => notices[k].loaded && !notices[k].now).join(',');
  useEffect(() => {
    if (!ready || !emptied) return;
    for (const kind of emptied.split(',') as NoticeKind[]) forget(kind);
  }, [ready, emptied, forget]);

  const shown = (kind: NoticeKind) => !isDismissed(kind, notices[kind].now);
  return needsAttentionCount({
    feesToCharge: isAdmin && shown('fees') ? fees.data : null,
    erasureRequests: isAdmin && shown('erasure') ? (erasure.data?.requests.length ?? 0) : 0,
    chargesOffWarning: isAdmin && !!chargesOff.data && shown('chargesOff'),
    waitingForCard: shown('cards') ? waitingForCard : { available: false, count: 0 },
    depositsWaiting: deposits.isError || !shown('deposits') ? null : deposits.data,
  });
}
