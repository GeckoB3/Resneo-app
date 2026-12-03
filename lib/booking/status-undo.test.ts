import {
  StatusUndoController,
  UNDO_COPY,
  UNDO_TARGET,
  UNDO_WINDOW_MS,
  cancellationNotificationDeferred,
  undoKindForStatus,
  type PendingUndo,
} from '@/lib/booking/status-undo';

function setup() {
  const notify = jest.fn((_id: string) => Promise.resolve());
  const onChange = jest.fn<void, [PendingUndo | null]>();
  const onNotifyError = jest.fn();
  let now = 1_000;
  const controller = new StatusUndoController({ notify, onChange, onNotifyError, now: () => now });
  return {
    controller,
    notify,
    onChange,
    onNotifyError,
    advance: (ms: number) => {
      now += ms;
      jest.advanceTimersByTime(ms);
    },
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('StatusUndoController (DD-3)', () => {
  it('holds a deferred cancellation message for 60 seconds, then sends it', async () => {
    const { controller, notify, onChange, advance } = setup();
    const item = controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    expect(item).toMatchObject({ kind: 'cancel', notifyDeferred: true, expiresAt: 1_000 + UNDO_WINDOW_MS.heldCancel });
    advance(59_999);
    expect(notify).not.toHaveBeenCalled();
    advance(1);
    expect(notify).toHaveBeenCalledWith('b1');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(controller.current()).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('sends at once on Send now, and only once', () => {
    const { controller, notify, advance } = setup();
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    controller.sendNow();
    expect(notify).toHaveBeenCalledTimes(1);
    advance(UNDO_WINDOW_MS.heldCancel);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('never sends the message after Undo', () => {
    const { controller, notify, advance } = setup();
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    const taken = controller.takeUndo();
    expect(taken).toMatchObject({ kind: 'cancel', bookingId: 'b1' });
    advance(UNDO_WINDOW_MS.heldCancel * 2);
    controller.flush();
    expect(notify).not.toHaveBeenCalled();
  });

  it('sends the held message when the reinstate is refused', () => {
    const { controller, notify } = setup();
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    const taken = controller.takeUndo()!;
    controller.undoRefused(taken);
    expect(notify).toHaveBeenCalledWith('b1');
  });

  it('sends a held message when the screen is left, never drops it', () => {
    const { controller, notify } = setup();
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    controller.flush();
    expect(notify).toHaveBeenCalledWith('b1');
    expect(controller.current()).toBeNull();
  });

  it('keeps one pending item: a new one settles the last first', () => {
    const { controller, notify } = setup();
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    controller.start({ kind: 'no_show', bookingId: 'b2' });
    expect(notify).toHaveBeenCalledWith('b1');
    expect(controller.current()).toMatchObject({ kind: 'no_show', bookingId: 'b2' });
  });

  it('offers 10 seconds and sends nothing when the server sent the message already', () => {
    const { controller, notify, advance } = setup();
    const item = controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: false });
    expect(item.expiresAt).toBe(1_000 + UNDO_WINDOW_MS.short);
    advance(UNDO_WINDOW_MS.short);
    expect(controller.current()).toBeNull();
    controller.flush();
    expect(notify).not.toHaveBeenCalled();
  });

  it('offers 10 seconds for No-show and Complete, with no message involved', () => {
    const { controller, notify, advance } = setup();
    controller.start({ kind: 'no_show', bookingId: 'b1', notifyDeferred: true });
    expect(controller.current()?.notifyDeferred).toBe(false);
    advance(UNDO_WINDOW_MS.short);
    expect(controller.current()).toBeNull();
    controller.start({ kind: 'complete', bookingId: 'b2' });
    controller.flush();
    expect(notify).not.toHaveBeenCalled();
  });

  it('reports a failed send', async () => {
    const { controller, notify, onNotifyError } = setup();
    notify.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    controller.start({ kind: 'cancel', bookingId: 'b1', notifyDeferred: true });
    controller.sendNow();
    await Promise.resolve();
    await Promise.resolve();
    expect(onNotifyError).toHaveBeenCalledWith('b1', expect.any(Error));
  });
});

describe('helpers', () => {
  it('maps a status change to its undo and back', () => {
    expect(undoKindForStatus('Cancelled')).toBe('cancel');
    expect(undoKindForStatus('No-Show')).toBe('no_show');
    expect(undoKindForStatus('Completed')).toBe('complete');
    expect(undoKindForStatus('Seated')).toBeNull();
    expect(UNDO_TARGET).toEqual({ cancel: 'Booked', no_show: 'Booked', complete: 'Seated' });
  });

  it('reads the deferred flag only when the server says true', () => {
    expect(cancellationNotificationDeferred({ cancellation_notification_deferred: true })).toBe(true);
    expect(cancellationNotificationDeferred({ cancellation_notification_deferred: 'true' })).toBe(false);
    expect(cancellationNotificationDeferred({})).toBe(false);
    expect(cancellationNotificationDeferred(null)).toBe(false);
  });

  it('has no em-dashes in its copy', () => {
    const words = JSON.stringify({ ...UNDO_COPY, heldNote: UNDO_COPY.heldNote(5) });
    expect(words).not.toMatch(/—/);
    expect(UNDO_COPY.heldNote(1)).toBe("We'll message the client in 1 second.");
  });
});
