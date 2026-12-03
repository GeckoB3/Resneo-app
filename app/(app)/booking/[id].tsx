import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';

import { BookingDetailPane } from '@/components/bookings/detail/BookingDetailPane';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { DetailSkeleton } from '@/components/ui/Skeletons';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { bookingSplitHref } from '@/lib/navigation/split-view-links';
import { useIsSplitView } from '@/lib/responsive';
import type { LinkActionLevel } from '@/types/linked-venues';

const LINK_ACTS: readonly LinkActionLevel[] = ['none', 'edit_existing', 'create_edit_cancel'];

type Params = {
  id: string;
  /**
   * A linked venue's booking opened full screen from the diary's sheet: the
   * grant and the venue ride along, since this route has no diary to learn
   * them from. Absent for our own booking.
   */
  linkedAct?: string;
  linkedVenueId?: string;
  linkedVenueName?: string;
  linkedPii?: string;
  linkedPractitionerName?: string;
};

export default function BookingDetailScreen() {
  const { id, linkedAct, linkedVenueId, linkedVenueName, linkedPii, linkedPractitionerName } =
    useLocalSearchParams<Params>();
  const router = useRouter();
  const bookingId = typeof id === 'string' ? id : undefined;

  // The link context, only when the params spell out a real grant and venue.
  const linked = useMemo<LinkedBookingContext | null>(() => {
    const act = LINK_ACTS.find((a) => a === linkedAct);
    if (!act || typeof linkedVenueId !== 'string' || !linkedVenueId) return null;
    return {
      act,
      venueId: linkedVenueId,
      venueName: typeof linkedVenueName === 'string' && linkedVenueName ? linkedVenueName : 'Linked business',
      pii: linkedPii === '1',
      practitionerName:
        typeof linkedPractitionerName === 'string' && linkedPractitionerName
          ? linkedPractitionerName
          : null,
    };
  }, [linkedAct, linkedVenueId, linkedVenueName, linkedPii, linkedPractitionerName]);

  /*
    A wide tablet shows a booking beside the Appointments list rather than as a page of its own
    (AP-12), so a link, a notification or a rotation that lands here goes there instead, with the
    booking chosen. A linked business's booking keeps this page: its grant rides in the params.
  */
  const split = useIsSplitView();
  const toSplit = split && Boolean(bookingId) && linked === null;
  useEffect(() => {
    if (toSplit && bookingId) router.dismissTo(bookingSplitHref(bookingId));
  }, [toSplit, bookingId, router]);

  if (!bookingId) {
    return (
      <Screen>
        <ErrorState message="Missing booking id in the route." />
      </Screen>
    );
  }

  if (toSplit) {
    return (
      <Screen padded={false}>
        <DetailSkeleton />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false}>
      <BookingDetailPane bookingId={bookingId} linked={linked} onDeleted={() => router.back()} />
    </Screen>
  );
}
