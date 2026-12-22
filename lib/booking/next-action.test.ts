import { bookingDetailActions } from '@/lib/booking/booking-status-actions';
import { bookingMoneyOwed, resolveNextAction, type NextActionInput } from '@/lib/booking/next-action';
import type { BookingStatus } from '@/types/booking-detail';

/** The sheet's own inputs for an ordinary appointment in `status`. */
function input(status: BookingStatus, overrides: Partial<NextActionInput> = {}): NextActionInput {
  const primary = bookingDetailActions(status, false).find((a) => a.kind === 'primary') ?? null;
  return {
    status,
    primaryStatus: primary ? { target: primary.target, label: primary.label } : null,
    canChange: true,
    arrivedOffered: status === 'Booked' || status === 'Confirmed',
    arrived: false,
    posCheckout: false,
    canTakePayment: false,
    moneyOwed: false,
    day: 'today',
    moveKind: 'reschedule',
    ...overrides,
  };
}

describe('resolveNextAction (DD-16)', () => {
  it('offers Arrived first on a booked or confirmed visit', () => {
    expect(resolveNextAction(input('Booked'))).toEqual({ kind: 'arrived', label: 'Arrived' });
    expect(resolveNextAction(input('Confirmed'))).toEqual({ kind: 'arrived', label: 'Arrived' });
  });

  it('offers Reschedule before the day, never Arrived or Start (AD-9, VI-2)', () => {
    for (const status of ['Booked', 'Confirmed'] as const) {
      for (const arrived of [false, true]) {
        expect(resolveNextAction(input(status, { day: 'before', arrived }))).toEqual({ kind: 'reschedule', label: 'Reschedule' });
      }
    }
    // A class goes to another session; an event is not moved at all.
    expect(resolveNextAction(input('Booked', { day: 'before', moveKind: 'class' }))).toMatchObject({ kind: 'reschedule', label: 'Move' });
    expect(resolveNextAction(input('Booked', { day: 'before', moveKind: null }))).toBeNull();
    expect(resolveNextAction(input('Booked', { day: 'before', canChange: false }))).toBeNull();
  });

  it('keeps Start for a visit nobody marked on the day, so it can still be completed', () => {
    expect(resolveNextAction(input('Booked', { day: 'after', arrivedOffered: false }))).toMatchObject({ target: 'Seated' });
  });

  it('offers Start once the client has arrived', () => {
    expect(resolveNextAction(input('Booked', { arrived: true }))).toEqual({
      kind: 'status',
      target: 'Seated',
      label: 'Start',
    });
  });

  it('offers Start where Arrived is not offered (a walk-in)', () => {
    expect(resolveNextAction(input('Booked', { arrivedOffered: false }))).toMatchObject({ target: 'Seated', label: 'Start' });
  });

  it('offers Check out on a started visit with money owed, else Complete', () => {
    expect(resolveNextAction(input('Seated', { posCheckout: true, moneyOwed: true }))).toEqual({
      kind: 'checkout',
      label: 'Check out',
    });
    expect(resolveNextAction(input('Seated', { canTakePayment: true, moneyOwed: true }))).toEqual({
      kind: 'take_payment',
      label: 'Take payment',
    });
    // Checkout open but nothing owed: Complete.
    expect(resolveNextAction(input('Seated', { posCheckout: true, moneyOwed: false }))).toMatchObject({
      target: 'Completed',
      label: 'Complete',
    });
    // Money owed but no way to take it here: Complete.
    expect(resolveNextAction(input('Seated', { moneyOwed: true }))).toMatchObject({ target: 'Completed' });
  });

  it('offers Check out on a completed visit with money owed, and nothing once paid', () => {
    expect(resolveNextAction(input('Completed', { posCheckout: true, moneyOwed: true }))).toMatchObject({ kind: 'checkout' });
    expect(resolveNextAction(input('Completed', { posCheckout: true, moneyOwed: false }))).toBeNull();
  });

  it('offers nothing primary for a Pending booking (waiting for a payment or a card)', () => {
    expect(resolveNextAction(input('Pending'))).toBeNull();
    expect(resolveNextAction(input('Pending', { posCheckout: true, moneyOwed: true }))).toBeNull();
  });

  it('never makes No-show the primary action (owner decision 7)', () => {
    const statuses: BookingStatus[] = ['Pending', 'Booked', 'Confirmed', 'Seated', 'Completed', 'No-Show', 'Cancelled'];
    for (const status of statuses) {
      for (const arrived of [true, false]) {
        const next = resolveNextAction(input(status, { arrived, posCheckout: true, moneyOwed: true }));
        expect(next?.kind === 'status' ? next.target : null).not.toBe('No-Show');
        expect(next?.label ?? '').not.toMatch(/no.?show/i);
      }
    }
  });

  it('offers nothing on a cancelled or no-show booking, or to someone who cannot change it', () => {
    expect(resolveNextAction(input('Cancelled'))).toBeNull();
    expect(resolveNextAction(input('No-Show'))).toBeNull();
    expect(resolveNextAction(input('Booked', { canChange: false }))).toBeNull();
  });

  it('leaves Start and Complete to the rows of a multi-service visit', () => {
    // The sheet filters Start and Complete out of a visit's header actions.
    expect(resolveNextAction(input('Booked', { arrived: true, primaryStatus: null }))).toBeNull();
    expect(resolveNextAction(input('Seated', { primaryStatus: null }))).toBeNull();
    // The visit-wide steps stay.
    expect(resolveNextAction(input('Booked', { primaryStatus: null }))).toMatchObject({ kind: 'arrived' });
    expect(resolveNextAction(input('Seated', { primaryStatus: null, posCheckout: true, moneyOwed: true }))).toMatchObject({
      kind: 'checkout',
    });
  });
});

describe('bookingMoneyOwed', () => {
  it('is a positive balance on a live, unpaid booking', () => {
    expect(bookingMoneyOwed({ status: 'Seated', balance_due_pence: 4500 })).toBe(true);
    expect(bookingMoneyOwed({ status: 'Seated', balance_due_pence: 0 })).toBe(false);
    expect(bookingMoneyOwed({ status: 'Seated', balance_due_pence: null })).toBe(false);
    expect(bookingMoneyOwed({ status: 'Completed', balance_due_pence: 4500, payment_state: 'paid' })).toBe(false);
    expect(bookingMoneyOwed({ status: 'Cancelled', balance_due_pence: 4500 })).toBe(false);
    expect(bookingMoneyOwed({ status: 'No-Show', balance_due_pence: 4500 })).toBe(false);
  });
});
