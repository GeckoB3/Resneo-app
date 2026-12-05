/**
 * What follows a booking dropped on another business's calendar (codebase health plan 5.5.5): the
 * one-step move inside a live collective, booking the client afresh on that calendar (through the
 * rebook bootstrap, as Rebook does), and then cancelling the original. Moved verbatim from
 * `app/(app)/(tabs)/index.tsx`, its useCallbacks in the order they ran there. The screen keeps the
 * state and the mutations and hands them in; the state setters (stable) are now listed in the deps.
 */
import type { Dispatch, SetStateAction } from 'react';
import { useCallback } from 'react';
import type { useRouter } from 'expo-router';

import type { CrossVenueMoveState } from '@/components/calendar/diary/DiaryCrossVenueSheets';
import { ApiError, apiFetch } from '@/lib/api/client';
import {
  collectiveMoveDoneMessage,
  crossVenueOriginalLabel,
  setPendingCrossVenueRebook,
  type PendingCrossVenueRebook,
} from '@/lib/calendar/cross-venue-rebook';
import { hapticSuccess } from '@/lib/haptics';
import { collectiveBookingTargetFor } from '@/lib/linked/collective-booking-target';
import type { useUpdateBookingStatus } from '@/lib/queries/useBookingMutations';
import type { useUpdateLinkedBooking } from '@/lib/queries/useLinkedCalendar';
import type { useMoveBookingToVenue } from '@/lib/queries/useMoveBookingToVenue';
import { writeRebookBootstrap } from '@/lib/rebook-bootstrap';
import type { useToast } from '@/providers/ToastProvider';
import type { BookingDetail } from '@/types/booking-detail';

export interface CrossVenueRebookInput {
  crossVenueMove: CrossVenueMoveState | null;
  setCrossVenueMove: Dispatch<SetStateAction<CrossVenueMoveState | null>>;
  moveToVenue: ReturnType<typeof useMoveBookingToVenue>;
  cancelOriginalPrompt: PendingCrossVenueRebook | null;
  setCancelOriginalPrompt: Dispatch<SetStateAction<PendingCrossVenueRebook | null>>;
  cancelOwnOriginal: ReturnType<typeof useUpdateBookingStatus>;
  cancelLinkedOriginal: ReturnType<typeof useUpdateLinkedBooking>;
  /** The day the diary is on ("YYYY-MM-DD"). */
  anchor: string;
  accessToken: string | null;
  staffCollective: Parameters<typeof collectiveBookingTargetFor>[0];
  /** Route params that send a new booking on one of our columns to the collective. */
  collectiveParamsFor: (calendarId: string | null) => Record<string, string>;
  router: ReturnType<typeof useRouter>;
  toast: ReturnType<typeof useToast>;
}

export function useCrossVenueRebook({
  crossVenueMove,
  setCrossVenueMove,
  moveToVenue,
  cancelOriginalPrompt,
  setCancelOriginalPrompt,
  cancelOwnOriginal,
  cancelLinkedOriginal,
  anchor,
  accessToken,
  staffCollective,
  collectiveParamsFor,
  router,
  toast,
}: CrossVenueRebookInput) {
  /** The collective move: one request, the server's sentence when it says no. */
  const confirmCollectiveMove = useCallback(() => {
    const move = crossVenueMove;
    const target = move?.collectiveMove;
    if (!move || !target) return;
    moveToVenue.mutate(
      {
        bookingId: move.booking.id,
        calendarId: target.targetCalendarId,
        bookingDate: anchor,
        bookingTime: move.time,
      },
      {
        onSuccess: (result) => {
          setCrossVenueMove(null);
          hapticSuccess();
          toast.success(
            collectiveMoveDoneMessage({
              targetCalendarName: move.targetCalendarName,
              venueName: result.venue_name,
              guestNotified: result.guest_notified,
              visitServiceName: result.visit ? (move.booking.serviceName ?? '') : null,
            }),
          );
          // The client would now be in two places: said after the move, as a drag says it (7.4).
          if (result.overlap_note) toast.info(result.overlap_note);
        },
        onError: (e) => {
          setCrossVenueMove(null);
          toast.error(e instanceof ApiError ? e.message : 'The booking could not be moved. Please try again.');
        },
      },
    );
  }, [crossVenueMove, moveToVenue, anchor, toast, setCrossVenueMove]);

  /**
   * Step one of a cross-account move: open the booking form on the target
   * calendar at the dropped slot, with the client's details filled in from the
   * booking that was dragged (through the rebook bootstrap, as Rebook does).
   * The service is chosen afresh: the target venue has its own catalogue.
   */
  const startCrossVenueRebook = useCallback(async () => {
    const move = crossVenueMove;
    if (!move) return;
    setCrossVenueMove(null);
    // The client's contact details: the partner feed carries them when the
    // link shares personal data; an own booking's come from its summary. A
    // failed read still books, with the name alone.
    const [first, ...rest] = (move.booking.guestName ?? '').trim().split(/\s+/);
    let firstName = first ?? '';
    let lastName = rest.join(' ');
    let email: string | null = null;
    let phone: string | null = null;
    if (move.sourceLinked) {
      email = move.sourceLinked.guestEmail ?? null;
      phone = move.sourceLinked.guestPhone ?? null;
    } else if (accessToken) {
      try {
        const summary = await apiFetch<BookingDetail>(
          `/api/venue/bookings/${move.booking.id}/summary`,
          { accessToken },
        );
        firstName = summary.guest?.first_name ?? firstName;
        lastName = summary.guest?.last_name ?? lastName;
        email = summary.guest?.email ?? null;
        phone = summary.guest?.phone ?? null;
      } catch {
        // Name only.
      }
    }
    await writeRebookBootstrap({
      v: 1,
      guest: { firstName, lastName, email, phone },
      initialDate: anchor,
    });
    setPendingCrossVenueRebook({
      originalBookingId: move.booking.id,
      originalOwnerVenueId: move.sourceVenue?.venueId ?? null,
      guestName: move.booking.guestName || 'The client',
      originalLabel: crossVenueOriginalLabel(move.booking.startTime, anchor, move.sourceCalendarName),
      targetLabel: `${move.targetCalendarName}'s calendar`,
    });
    if (move.targetLinked) {
      // A partner's column: the form scoped to that venue (or the collective
      // it books through), as the slot menu does.
      const { venue, practitionerId } = move.targetLinked;
      const collective = collectiveBookingTargetFor(staffCollective, venue.venueId, practitionerId);
      router.push({
        pathname: '/booking/new',
        params: {
          ownerVenueId: collective ? collective.id : venue.venueId,
          ownerVenueName: collective ? collective.name : venue.venueName,
          date: anchor,
          time: move.time,
          ...(practitionerId ? { practitionerId } : {}),
        },
      });
      return;
    }
    router.push({
      pathname: '/booking/new',
      params: {
        ...collectiveParamsFor(move.targetColumnId),
        date: anchor,
        practitionerId: move.targetColumnId,
        time: move.time,
      },
    });
  }, [crossVenueMove, accessToken, anchor, staffCollective, collectiveParamsFor, router, setCrossVenueMove]);

  /** Step two: cancel the original through the ordinary cancel path (client told, deposit rules applied). */
  const cancelOriginalAfterRebook = useCallback(() => {
    const prompt = cancelOriginalPrompt;
    if (!prompt) return;
    const done = () => {
      setCancelOriginalPrompt(null);
      toast.success(`Cancelled the original booking with ${prompt.guestName}.`);
    };
    const failed = (e: unknown) =>
      toast.error(e instanceof ApiError ? e.message : 'Could not cancel the original booking.');
    // Just this one service: the rest of a visit stays (split-visit plan 7.6,
    // G17). The linked route already cancels only the row it names.
    if (prompt.originalOwnerVenueId) {
      cancelLinkedOriginal.mutate(
        { bookingId: prompt.originalBookingId, changes: { status: 'Cancelled' } },
        { onSuccess: done, onError: failed },
      );
      return;
    }
    cancelOwnOriginal.mutate(
      { status: 'Cancelled', cancel_scope: 'service' },
      { onSuccess: done, onError: failed },
    );
  }, [cancelOriginalPrompt, cancelLinkedOriginal, cancelOwnOriginal, toast, setCancelOriginalPrompt]);

  return { confirmCollectiveMove, startCrossVenueRebook, cancelOriginalAfterRebook };
}
