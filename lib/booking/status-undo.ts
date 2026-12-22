import type { BookingStatus } from '@/types/booking-detail';

/**
 * Undo after Cancel, No-show and Complete on the booking sheet (web UX review DD-3, plan §12.6).
 *
 * The contract with the web (Docs/MOBILE_API.md, "Undo after a status change"):
 *  - Cancel sends `defer_cancellation_guest_notification: true` on the status PATCH. A server that
 *    holds the client's cancellation message answers `cancellation_notification_deferred: true`;
 *    the app then offers Undo for 60 seconds with "Send now". When the time is up, "Send now" is
 *    pressed or the screen is left, it asks the server to send the message:
 *    `POST /api/venue/bookings/{id}/cancellation-notify` (204 sent; 404 from an older server means
 *    the message already went at cancel time). Undo reinstates the booking (`{ status: 'Booked' }`)
 *    and the message is never sent. A server that ignores the flag sent the message already: Undo
 *    is offered for 10 seconds and nothing is said about sending.
 *  - No-show: 10 seconds, Undo marks it Booked again (the existing Undo No-Show).
 *  - Complete: 10 seconds, Undo takes it back to started (the existing Reopen).
 *  - Arrived: 10 seconds, Undo clears it again (`{ client_arrived: false }`, UX audit AD-9). Not a
 *    status, so it has no entry in {@link UNDO_TARGET}.
 *
 * One pending item at a time: a new one first settles the last (sending a held message). Leaving
 * the screen settles it the same way, so a held cancellation message is sent, never dropped.
 *
 * Pure (timers and the network are injected), so the bookkeeping is tested without rendering.
 */
export type StatusUndoKind = 'cancel' | 'no_show' | 'complete';
export type UndoKind = StatusUndoKind | 'arrived';

export interface PendingUndo {
  kind: UndoKind;
  bookingId: string;
  /** Cancel only: the server is holding the client's message until told to send it. */
  notifyDeferred: boolean;
  /** When the offer ends (ms since epoch). */
  expiresAt: number;
}

/** How long each offer lasts. */
export const UNDO_WINDOW_MS = {
  /** A cancel whose message is held, as moves hold theirs. */
  heldCancel: 60_000,
  /** Everything else. */
  short: 10_000,
} as const;

/** The status Undo goes back to. */
export const UNDO_TARGET: Record<StatusUndoKind, BookingStatus> = {
  cancel: 'Booked',
  no_show: 'Booked',
  complete: 'Seated',
};

/** Every user-facing word of the undo bar. */
export const UNDO_COPY = {
  cancelled: 'Appointment cancelled.',
  noShow: 'Marked as no-show.',
  complete: 'Marked complete.',
  arrived: 'Marked as arrived.',
  undo: 'Undo',
  sendNow: 'Send now',
  /** Under the held cancel: says what the timer is for. */
  heldNote: (seconds: number) => `We'll message the client in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
  undone: {
    cancel: 'Appointment reinstated.',
    no_show: 'No-show undone.',
    complete: 'Marked as started again.',
    arrived: 'Arrived cleared.',
  } satisfies Record<UndoKind, string>,
  notifySent: 'Cancellation message sent to the client.',
  notifyFailed: 'We could not send the cancellation message. Open the booking to message the client.',
  undoFailed: 'We could not undo that. Please try again.',
} as const;

export function undoHeadline(kind: UndoKind): string {
  if (kind === 'cancel') return UNDO_COPY.cancelled;
  if (kind === 'no_show') return UNDO_COPY.noShow;
  if (kind === 'arrived') return UNDO_COPY.arrived;
  return UNDO_COPY.complete;
}

/** Which undo a successful status change offers, if any. */
export function undoKindForStatus(status: BookingStatus): StatusUndoKind | null {
  if (status === 'Cancelled') return 'cancel';
  if (status === 'No-Show') return 'no_show';
  if (status === 'Completed') return 'complete';
  return null;
}

/** Whether the cancel PATCH's answer says the server is holding the client's message. */
export function cancellationNotificationDeferred(response: unknown): boolean {
  return (
    !!response &&
    typeof response === 'object' &&
    (response as { cancellation_notification_deferred?: unknown }).cancellation_notification_deferred === true
  );
}

type TimerId = ReturnType<typeof setTimeout>;

export interface StatusUndoDeps {
  /** Ask the server to send the held cancellation message. Resolves when sent (or already sent). */
  notify: (bookingId: string) => Promise<void>;
  /** Told whenever the pending item changes (null when none). */
  onChange: (pending: PendingUndo | null) => void;
  /** A held message could not be sent. */
  onNotifyError?: (bookingId: string, error: unknown) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => TimerId;
  clearTimer?: (id: TimerId) => void;
}

export class StatusUndoController {
  private pending: PendingUndo | null = null;
  private timer: TimerId | null = null;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => TimerId;
  private readonly clearTimer: (id: TimerId) => void;

  constructor(private readonly deps: StatusUndoDeps) {
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((id) => clearTimeout(id));
  }

  current(): PendingUndo | null {
    return this.pending;
  }

  /** Offer Undo for a status change that just succeeded. Settles any earlier offer first. */
  start(input: { kind: UndoKind; bookingId: string; notifyDeferred?: boolean }): PendingUndo {
    this.flush();
    const notifyDeferred = input.kind === 'cancel' && input.notifyDeferred === true;
    const ms = notifyDeferred ? UNDO_WINDOW_MS.heldCancel : UNDO_WINDOW_MS.short;
    const item: PendingUndo = { kind: input.kind, bookingId: input.bookingId, notifyDeferred, expiresAt: this.now() + ms };
    this.pending = item;
    this.timer = this.setTimer(() => void this.settle(item), ms);
    this.deps.onChange(item);
    return item;
  }

  /** "Send now": the held message goes at once and the offer ends. Resolves true once it is sent. */
  sendNow(): Promise<boolean> {
    return this.pending ? this.settle(this.pending) : Promise.resolve(false);
  }

  /**
   * Undo pressed: ends the offer WITHOUT sending a held message and returns what to undo. The
   * caller sends the revert; if the server refuses it, call {@link undoRefused}.
   */
  takeUndo(): PendingUndo | null {
    const item = this.pending;
    if (!item) return null;
    this.clear();
    return item;
  }

  /**
   * The revert was refused (the slot was taken since, for one): the booking stays cancelled, so the
   * client must still be told.
   */
  undoRefused(item: PendingUndo): void {
    if (item.kind === 'cancel' && item.notifyDeferred) void this.send(item.bookingId);
  }

  /** The screen is going away (or a new offer replaces this one): send a held message, never drop it. */
  flush(): void {
    if (this.pending) void this.settle(this.pending);
  }

  private settle(item: PendingUndo): Promise<boolean> {
    if (this.pending !== item) return Promise.resolve(false);
    this.clear();
    if (item.kind === 'cancel' && item.notifyDeferred) return this.send(item.bookingId);
    return Promise.resolve(false);
  }

  private clear(): void {
    if (this.timer) this.clearTimer(this.timer);
    this.timer = null;
    this.pending = null;
    this.deps.onChange(null);
  }

  private async send(bookingId: string): Promise<boolean> {
    try {
      await this.deps.notify(bookingId);
      return true;
    } catch (error) {
      this.deps.onNotifyError?.(bookingId, error);
      return false;
    }
  }
}
