import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAcceptUnpaidGuard } from '@/components/bookings/AcceptUnpaidSheet';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import { ApiError } from '@/lib/api/client';
import { bookingStatusChange, type CancelScope, type CancelledBy } from '@/lib/booking/cancel-scope';
import {
  StatusUndoController,
  UNDO_COPY,
  UNDO_TARGET,
  cancellationNotificationDeferred,
  undoKindForStatus,
  type PendingUndo,
} from '@/lib/booking/status-undo';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { postCancellationNotify } from '@/lib/queries/cancellation-notify';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { invalidateBookingCaches, useSetBookingAttendance, useUpdateBookingStatus } from '@/lib/queries/useBookingMutations';
import { useToast } from '@/providers/ToastProvider';
import type { BookingStatus } from '@/types/booking-detail';

export type StatusChangeOptions = { cancelScope?: CancelScope; cancelledBy?: CancelledBy };

/**
 * A booking host's status changes (the sheet and the full-screen route share it): the PATCH, the
 * unpaid-promotion guard, and Undo after Cancel, No-show and Complete (DD-3, `lib/booking/status-undo.ts`).
 *
 * A cancel asks the server to hold the client's message (`defer_cancellation_guest_notification`).
 * The held message goes when the undo window ends, on "Send now", or when this host lets go of the
 * booking: another booking opens, the sheet closes, the screen unmounts, or the app goes to the
 * background. Undo never sends it.
 */
export function useBookingStatusFlow(bookingId: string | null, options?: { errorHaptic?: boolean }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const accessToken = useAccessToken();
  const tokenRef = useRef(accessToken);
  const updateStatus = useUpdateBookingStatus(bookingId ?? '');
  const attendance = useSetBookingAttendance(bookingId ?? '');
  const acceptUnpaidGuard = useAcceptUnpaidGuard();
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null);
  const toastRef = useRef(toast);
  /** The booking this host shows now: a change that lands after the host let go of it is settled at once. */
  const currentIdRef = useRef(bookingId);
  useEffect(() => {
    tokenRef.current = accessToken;
    toastRef.current = toast;
    currentIdRef.current = bookingId;
  });

  // Made on first use (never during render), and kept for the host's lifetime.
  const controllerRef = useRef<StatusUndoController | null>(null);
  const getController = useCallback((): StatusUndoController => {
    if (!controllerRef.current) {
      controllerRef.current = new StatusUndoController({
        notify: async (id) => {
          await postCancellationNotify(tokenRef.current, id);
          // The timeline gains the message.
          invalidateBookingCaches(queryClient, tokenRef.current, id);
        },
        onChange: setPendingUndo,
        onNotifyError: () => toastRef.current.error(UNDO_COPY.notifyFailed),
      });
    }
    return controllerRef.current;
  }, [queryClient]);

  // Letting go of a booking settles its offer: a held message is sent, never dropped.
  useEffect(() => () => getController().flush(), [bookingId, getController]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') getController().flush();
    });
    return () => sub.remove();
  }, [getController]);

  const handleStatusChange = useCallback(
    (status: BookingStatus, opts?: StatusChangeOptions) => {
      if (!bookingId) return;
      // The visit has moved on, so taking Arrived back is no longer what Undo would mean.
      if (getController().current()?.kind === 'arrived') getController().flush();
      const run = (acceptUnpaid: boolean) => {
        // Cancel just this service of a visit when asked (split-visit plan G17), who cancelled when
        // the cancel asked (web R1125-F4), and hold the client's message while Undo is offered.
        updateStatus.mutate(
          bookingStatusChange(status, {
            acceptUnpaid,
            cancelScope: opts?.cancelScope,
            cancelledBy: opts?.cancelledBy,
            deferNotification: status === 'Cancelled',
          }),
          {
            onSuccess: (data) => {
              // Warning buzz for the destructive states; success for forward progress.
              if (status === 'Cancelled' || status === 'No-Show') hapticWarning();
              else hapticSuccess();
              const kind = undoKindForStatus(status);
              if (kind) {
                getController().start({
                  kind,
                  bookingId,
                  notifyDeferred: kind === 'cancel' && cancellationNotificationDeferred(data),
                });
                // The sheet closed (or moved on) while the change was on its way: nobody can see
                // Undo, so the held message goes now.
                if (currentIdRef.current !== bookingId) getController().flush();
              }
            },
            onError: (error) => {
              // Accepting a Pending booking whose deposit is still owed: offer the payment link or
              // an explicit accept rather than an error toast.
              if (!acceptUnpaid && acceptUnpaidGuard.intercept(bookingId, error, () => run(true))) return;
              if (options?.errorHaptic) hapticWarning();
              toast.error(error instanceof ApiError ? error.message : 'Could not update booking.');
            },
          },
        );
      };
      run(false);
    },
    [bookingId, updateStatus, acceptUnpaidGuard, getController, toast, options?.errorHaptic],
  );

  /** The booking was just marked arrived: offer Undo, as after the other one-tap changes (AD-9). */
  const handleArrived = useCallback(() => {
    if (bookingId && currentIdRef.current === bookingId) getController().start({ kind: 'arrived', bookingId });
  }, [bookingId, getController]);

  const undo = useCallback(() => {
    const controller = getController();
    const item = controller.takeUndo();
    if (!item) return;
    track(ANALYTICS_EVENTS.bookingStatusUndone, { kind: item.kind });
    const outcome = {
      onSuccess: () => {
        hapticSuccess();
        toast.success(UNDO_COPY.undone[item.kind]);
      },
      onError: (error: unknown) => {
        hapticWarning();
        // The server's own sentence, e.g. the time has been booked since.
        toast.error(error instanceof ApiError ? error.message : UNDO_COPY.undoFailed);
        controller.undoRefused(item);
      },
    };
    if (item.kind === 'arrived') attendance.mutate({ client_arrived: false }, outcome);
    else updateStatus.mutate(UNDO_TARGET[item.kind], outcome);
  }, [getController, updateStatus, attendance, toast]);

  const sendNow = useCallback(() => {
    void getController()
      .sendNow()
      .then((sent) => {
        if (sent) toastRef.current.success(UNDO_COPY.notifySent);
      });
  }, [getController]);

  return {
    handleStatusChange,
    handleArrived,
    actionLoading: updateStatus.isPending,
    guardSheet: acceptUnpaidGuard.sheet,
    pendingUndo,
    undo,
    sendNow,
  };
}
