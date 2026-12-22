import { useState } from 'react';

import type { RescheduleTarget } from '@/components/calendar/RescheduleSheet';
import { timeToMinutes, minutesToTime } from '@/components/calendar/grid-layout';
import { bookingModificationNotifyOutcome } from '@/lib/booking/modification-notify-result';
import { visitRestoreRequest } from '@/lib/booking/visit-schedule-request';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useNotifyBookingModification, type useRescheduleBooking } from '@/lib/queries/useBookingMutations';
import type { useMoveWholeVisit } from '@/lib/queries/useMoveWholeVisit';
import type { useVisitSchedule } from '@/lib/queries/useVisitMutations';
import { useToast } from '@/providers/ToastProvider';

/** A move that has just been saved, with the client's message held back until staff say. */
export interface MovedBooking {
  bookingId: string;
  durationChanged: boolean;
  /** Every business's services of the visit went together (7.5). */
  allBusinesses: boolean;
}

/**
 * The Reschedule sheet's question after a move (UX audit AD-5): let the client know, don't, or put
 * it back. The diary's drag has always asked; the sheet used to message the client without saying so.
 */
export function useRescheduleNotice(input: {
  target: RescheduleTarget | null;
  onClose: () => void;
  reschedule: ReturnType<typeof useRescheduleBooking>;
  visitSchedule: ReturnType<typeof useVisitSchedule>;
  moveWholeVisit: ReturnType<typeof useMoveWholeVisit>;
}) {
  const { target, onClose, reschedule, visitSchedule, moveWholeVisit } = input;
  const toast = useToast();
  const notifyModification = useNotifyBookingModification();
  const [moved, setMoved] = useState<MovedBooking | null>(null);
  const [undoing, setUndoing] = useState(false);

  function notify() {
    if (!target) return;
    notifyModification.mutate(
      // A visit is one notice, against its first service, which describes all of it.
      { bookingId: target.visit?.leadBookingId ?? target.id },
      {
        // A 200 does not mean the client heard: the server says when nothing went, and why.
        onSuccess: (result) => {
          const outcome = bookingModificationNotifyOutcome(result);
          if (outcome.sent) toast.success(outcome.message);
          else toast.info(outcome.message);
        },
        onError: () => toast.error('Could not notify the client.'),
      },
    );
    onClose();
  }

  /** Back to the day, time and length it had. Nobody is told about a change that was undone. */
  async function undo() {
    if (!target || !moved) return;
    setUndoing(true);
    const time = target.time.slice(0, 5);
    try {
      if (moved.allBusinesses) {
        await moveWholeVisit.mutateAsync({
          anchor_booking_id: target.visit?.leadBookingId ?? target.id,
          booking_date: target.date,
          booking_time: time,
          defer_modification_guest_notification: true,
        });
      } else if (target.visit) {
        await visitSchedule.mutateAsync({
          // A shift back cannot restore a length, so a changed one names every row as it was.
          ...(moved.durationChanged
            ? visitRestoreRequest({ services: target.visit.services, date: target.date })
            : { shift: { booking_date: target.date, booking_time: `${time}:00` } }),
          allow_manual_overlap: true,
          acknowledge_visit_overlap: true,
          allow_outside_hours: true,
          allow_during_breaks: true,
          skip_booking_modification_guest_notification: true,
        });
      } else {
        const end = target.durationMinutes != null ? timeToMinutes(time) + target.durationMinutes : null;
        await reschedule.mutateAsync({
          date: target.date,
          time: `${time}:00`,
          skipGuestNotification: true,
          ...(moved.durationChanged && target.durationMinutes != null
            ? { durationMinutes: target.durationMinutes }
            : target.keepLength && end != null && end < 24 * 60
              ? { endTime: `${minutesToTime(end)}:00` }
              : {}),
        });
      }
      hapticSuccess();
      toast.success('Change undone.');
      onClose();
    } catch {
      hapticWarning();
      toast.error('Could not undo the change.');
    } finally {
      setUndoing(false);
    }
  }

  return {
    /** Set once a move of THIS booking has landed and the question is on screen. */
    moved: moved && moved.bookingId === target?.id ? moved : null,
    ask: setMoved,
    /** A new booking on the sheet starts without an old answer. */
    reset: () => setMoved(null),
    undoing,
    notify,
    undo,
  };
}
