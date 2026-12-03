import type { ReactNode } from 'react';

import { BookingDetailPane } from '@/components/bookings/detail/BookingDetailPane';
import { FocusOnChange, ListDetailSplit } from '@/components/layout/ListDetailSplit';

export const BOOKING_SPLIT_EMPTY_TEXT = 'Choose an appointment to see it here.';

type Props = {
  split: boolean;
  /** The chosen booking (the tab's `openBookingId`), or null. */
  bookingId: string | null;
  /** Let go of the chosen booking (after it was deleted). */
  onClear: () => void;
  /** The Appointments list, unchanged. */
  children: ReactNode;
};

/**
 * Appointments on a wide tablet (AP-12): the list on the left, the chosen booking's full detail on
 * the right, in place of the bottom sheet a phone opens. The choice is the tab's own state, so it
 * survives a rotation: turned to portrait, the same booking opens in the sheet instead.
 */
export function BookingsSplitView({ split, bookingId, onClear, children }: Props) {
  return (
    <ListDetailSplit
      split={split}
      emptyDetailText={BOOKING_SPLIT_EMPTY_TEXT}
      detail={
        bookingId ? (
          <FocusOnChange focusKey={bookingId}>
            {/* Keyed, so a new choice starts with its own status flow and Undo. */}
            <BookingDetailPane key={bookingId} bookingId={bookingId} onDeleted={onClear} />
          </FocusOnChange>
        ) : null
      }>
      {children}
    </ListDetailSplit>
  );
}
