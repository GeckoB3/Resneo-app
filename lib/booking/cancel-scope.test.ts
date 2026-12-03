import {
  bookingStatusChange,
  bookingStatusPatchBody,
  cancelScopeQuestion,
  liveVisitServiceCount,
} from '@/lib/booking/cancel-scope';

describe('bookingStatusPatchBody (split-visit plan G17)', () => {
  it('cancels just this service when asked', () => {
    expect(bookingStatusPatchBody({ status: 'Cancelled', cancelScope: 'service' })).toEqual({
      status: 'Cancelled',
      cancel_scope: 'service',
    });
  });

  it('keeps the cascade for "Cancel all with us": no scope is sent', () => {
    expect(bookingStatusPatchBody({ status: 'Cancelled', cancelScope: 'part' })).toEqual({ status: 'Cancelled' });
    expect(bookingStatusPatchBody({ status: 'Cancelled' })).toEqual({ status: 'Cancelled' });
  });

  it('never sends a scope on another status, and keeps the unpaid acknowledgement', () => {
    expect(bookingStatusPatchBody({ status: 'Booked', acceptUnpaid: true, cancelScope: 'service' })).toEqual({
      status: 'Booked',
      accept_unpaid: true,
    });
  });
});

describe('bookingStatusChange', () => {
  it('builds the narrow cancel the mutation sends', () => {
    expect(bookingStatusChange('Cancelled', { cancelScope: 'service' })).toEqual({
      status: 'Cancelled',
      cancel_scope: 'service',
    });
    expect(bookingStatusChange('Cancelled')).toBe('Cancelled');
    expect(bookingStatusChange('Booked', { acceptUnpaid: true })).toEqual({ status: 'Booked', accept_unpaid: true });
  });
});

describe('the cancel choice', () => {
  it('counts only the services still to happen', () => {
    expect(
      liveVisitServiceCount([
        { status: 'Booked' },
        { status: 'Seated' },
        { status: 'Cancelled' },
        { status: 'No-Show' },
        { status: 'Completed' },
      ]),
    ).toBe(2);
  });

  it('asks in the web wording, with plain fallbacks', () => {
    expect(cancelScopeQuestion('Brow Wax', 'QA Client')).toBe(
      'Cancel just Brow Wax, or every service QA Client has with you on this visit?',
    );
    expect(cancelScopeQuestion(null, '')).toBe(
      'Cancel just this service, or every service the client has with you on this visit?',
    );
  });
});

describe('cancelled_by on the cancel (web R1125-F4)', () => {
  it('sends who cancelled only on a cancel that asked', () => {
    expect(bookingStatusPatchBody({ status: 'Cancelled', cancelledBy: 'business' })).toEqual({
      status: 'Cancelled',
      cancelled_by: 'business',
    });
    expect(bookingStatusPatchBody({ status: 'Cancelled', cancelScope: 'service', cancelledBy: 'client' })).toEqual({
      status: 'Cancelled',
      cancel_scope: 'service',
      cancelled_by: 'client',
    });
    expect(bookingStatusPatchBody({ status: 'Cancelled' })).toEqual({ status: 'Cancelled' });
    expect(bookingStatusPatchBody({ status: 'No-Show', cancelledBy: 'business' })).toEqual({ status: 'No-Show' });
  });

  it('carries it through the status change the hosts pass to the mutation', () => {
    expect(bookingStatusChange('Cancelled', { cancelledBy: 'business' })).toEqual({
      status: 'Cancelled',
      cancelled_by: 'business',
    });
    expect(bookingStatusChange('Cancelled', { cancelScope: 'service', cancelledBy: 'client' })).toEqual({
      status: 'Cancelled',
      cancel_scope: 'service',
      cancelled_by: 'client',
    });
  });
});

describe('holding the cancellation message for Undo (DD-3)', () => {
  it('sends the flag on a cancel only', () => {
    expect(bookingStatusPatchBody({ status: 'Cancelled', deferNotification: true })).toEqual({
      status: 'Cancelled',
      defer_cancellation_guest_notification: true,
    });
    expect(bookingStatusPatchBody({ status: 'No-Show', deferNotification: true })).toEqual({ status: 'No-Show' });
    expect(bookingStatusPatchBody({ status: 'Cancelled' })).toEqual({ status: 'Cancelled' });
  });

  it('carries it with the scope and who cancelled', () => {
    expect(bookingStatusChange('Cancelled', { deferNotification: true })).toEqual({
      status: 'Cancelled',
      defer_cancellation_guest_notification: true,
    });
    expect(bookingStatusChange('Cancelled', { cancelScope: 'service', cancelledBy: 'client', deferNotification: true })).toEqual({
      status: 'Cancelled',
      cancel_scope: 'service',
      cancelled_by: 'client',
      defer_cancellation_guest_notification: true,
    });
    // A status that is not a cancel stays bare.
    expect(bookingStatusChange('Completed', { deferNotification: true })).toBe('Completed');
  });
});
