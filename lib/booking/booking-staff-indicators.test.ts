import {
  canShowCancelStaffAttendanceConfirmationAction,
  canShowConfirmStaffAttendanceConfirmationAction,
  canShowStaffAttendanceToggle,
  depositPillAppliesToStatus,
  depositPillWord,
  hasSettleableDeposit,
  isAttendanceConfirmed,
  showAttendanceConfirmedSupplementPill,
  showDepositFailedPill,
  showDepositPendingPill,
} from '@/lib/booking/booking-staff-indicators';

/**
 * Staff-facing booking indicator derivations (pure): which pills show and
 * whether the attendance confirm/cancel actions are available, derived purely
 * from booking row fields.
 */

describe('showDepositPendingPill', () => {
  it('shows only when deposit_status is Pending and the amount is positive', () => {
    expect(showDepositPendingPill({ deposit_status: 'Pending', deposit_amount_pence: 1000 })).toBe(true);
  });

  it('hides when the deposit status is not Pending', () => {
    expect(showDepositPendingPill({ deposit_status: 'Paid', deposit_amount_pence: 1000 })).toBe(false);
    expect(showDepositPendingPill({ deposit_amount_pence: 1000 })).toBe(false);
  });

  it('hides when the amount is zero, missing, or negative', () => {
    expect(showDepositPendingPill({ deposit_status: 'Pending', deposit_amount_pence: 0 })).toBe(false);
    expect(showDepositPendingPill({ deposit_status: 'Pending' })).toBe(false);
    expect(showDepositPendingPill({ deposit_status: 'Pending', deposit_amount_pence: -50 })).toBe(false);
  });
});

describe('showDepositFailedPill', () => {
  it('shows whenever the deposit status is Failed', () => {
    expect(showDepositFailedPill({ deposit_status: 'Failed', deposit_amount_pence: 2000 })).toBe(true);
  });

  it('has NO amount gate, unlike the pending pill', () => {
    // A `payment_with_setup` card-hold row carries deposit_amount_pence NULL,
    // and a Failed state there is still a failed collection attempt.
    expect(showDepositFailedPill({ deposit_status: 'Failed' })).toBe(true);
    expect(showDepositFailedPill({ deposit_status: 'Failed', deposit_amount_pence: 0 })).toBe(true);
  });

  it('hides for every other deposit state', () => {
    expect(showDepositFailedPill({ deposit_status: 'Pending', deposit_amount_pence: 2000 })).toBe(false);
    expect(showDepositFailedPill({ deposit_status: 'Paid' })).toBe(false);
    expect(showDepositFailedPill({ deposit_status: 'Waived' })).toBe(false);
    expect(showDepositFailedPill({})).toBe(false);
  });
});

describe('depositPillAppliesToStatus', () => {
  it('allows the live statuses a deposit can still be owed in', () => {
    // Booked/Confirmed included: accept-without-payment leaves an accepted
    // booking still owing its deposit, and staff must keep seeing that.
    expect(depositPillAppliesToStatus('Pending')).toBe(true);
    expect(depositPillAppliesToStatus('Booked')).toBe(true);
    expect(depositPillAppliesToStatus('Confirmed')).toBe(true);
  });

  it('blocks it once the booking is over', () => {
    // Cancelled rows keep their stale deposit columns; a red pill there would
    // send staff chasing money nobody owes.
    expect(depositPillAppliesToStatus('Cancelled')).toBe(false);
    expect(depositPillAppliesToStatus('Completed')).toBe(false);
    expect(depositPillAppliesToStatus('No-Show')).toBe(false);
    expect(depositPillAppliesToStatus('Seated')).toBe(false);
    expect(depositPillAppliesToStatus(null)).toBe(false);
  });
});

describe('isAttendanceConfirmed', () => {
  it('is true when lifecycle status is Confirmed', () => {
    expect(isAttendanceConfirmed({ status: 'Confirmed' })).toBe(true);
  });

  it('is true when either attendance timestamp is a non-blank string', () => {
    expect(isAttendanceConfirmed({ guest_attendance_confirmed_at: '2026-06-09T10:00:00' })).toBe(true);
    expect(isAttendanceConfirmed({ staff_attendance_confirmed_at: '2026-06-09T10:00:00' })).toBe(true);
  });

  it('is false with no Confirmed status and no (non-blank) timestamps', () => {
    expect(isAttendanceConfirmed({ status: 'Booked' })).toBe(false);
    expect(isAttendanceConfirmed({})).toBe(false);
    expect(isAttendanceConfirmed({ guest_attendance_confirmed_at: '   ' })).toBe(false);
    expect(isAttendanceConfirmed({ guest_attendance_confirmed_at: null })).toBe(false);
  });
});

describe('showAttendanceConfirmedSupplementPill', () => {
  it('shows a supplement pill when attendance is confirmed but status is not Confirmed', () => {
    expect(
      showAttendanceConfirmedSupplementPill({ status: 'Booked', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(true);
  });

  it('hides the supplement when the primary status is already Confirmed', () => {
    expect(
      showAttendanceConfirmedSupplementPill({ status: 'Confirmed', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(false);
  });

  it('hides when no attendance timestamp is set', () => {
    expect(showAttendanceConfirmedSupplementPill({ status: 'Booked' })).toBe(false);
  });
});

describe('canShowConfirmStaffAttendanceConfirmationAction', () => {
  it('offers confirm when nobody has confirmed yet on an actionable status', () => {
    expect(canShowConfirmStaffAttendanceConfirmationAction({ status: 'Booked' })).toBe(true);
  });

  it('does not offer confirm while Pending: Accept is the way forward (web QA BKG-A-F8)', () => {
    expect(canShowConfirmStaffAttendanceConfirmationAction({ status: 'Pending' })).toBe(false);
  });

  it('never offers confirm for walk-ins', () => {
    expect(canShowConfirmStaffAttendanceConfirmationAction({ status: 'Booked', source: 'walk-in' })).toBe(false);
  });

  it('does not offer confirm once attendance is already confirmed', () => {
    expect(
      canShowConfirmStaffAttendanceConfirmationAction({ status: 'Booked', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(false);
    expect(canShowConfirmStaffAttendanceConfirmationAction({ status: 'Confirmed' })).toBe(false);
  });

  it('does not offer confirm on in-progress/terminal statuses', () => {
    for (const status of ['Cancelled', 'No-Show', 'Completed', 'Seated'] as const) {
      expect(canShowConfirmStaffAttendanceConfirmationAction({ status })).toBe(false);
    }
  });
});

describe('canShowCancelStaffAttendanceConfirmationAction', () => {
  it('offers cancel when attendance is confirmed on an actionable status', () => {
    expect(
      canShowCancelStaffAttendanceConfirmationAction({ status: 'Booked', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(true);
  });

  it('does not offer cancel when attendance was never confirmed', () => {
    expect(canShowCancelStaffAttendanceConfirmationAction({ status: 'Booked' })).toBe(false);
  });

  it('never offers cancel for walk-ins', () => {
    expect(
      canShowCancelStaffAttendanceConfirmationAction({ status: 'Booked', source: 'walk-in', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(false);
  });

  it('does not offer cancel on in-progress/terminal statuses even if confirmed', () => {
    expect(
      canShowCancelStaffAttendanceConfirmationAction({ status: 'Completed', staff_attendance_confirmed_at: '2026-06-09T10:00:00' }),
    ).toBe(false);
    // 'Confirmed' lifecycle status counts as attendance-confirmed and is actionable.
    expect(canShowCancelStaffAttendanceConfirmationAction({ status: 'Confirmed' })).toBe(true);
  });
});

describe('canShowStaffAttendanceToggle', () => {
  it('hides the attendance toggle for a Confirmed booking that offers "Undo confirm"', () => {
    // The reported duplicate: status revert "Undo confirm" (→ Booked) already
    // cancels the confirmation, so the staff "Unconfirm" toggle is redundant.
    expect(
      canShowStaffAttendanceToggle(
        { status: 'Confirmed', staff_attendance_confirmed_at: '2026-06-09T10:00:00' },
        'Booked',
      ),
    ).toBe(false);
    // ...and also when only the lifecycle status (no staff timestamp) confirms it.
    expect(canShowStaffAttendanceToggle({ status: 'Confirmed' }, 'Booked')).toBe(false);
  });

  it('still shows the toggle on a Confirmed booking if no Undo-confirm revert is present', () => {
    expect(canShowStaffAttendanceToggle({ status: 'Confirmed' }, undefined)).toBe(true);
    expect(canShowStaffAttendanceToggle({ status: 'Confirmed' }, null)).toBe(true);
  });

  it('shows "Confirm" for a Booked booking nobody has confirmed yet', () => {
    expect(canShowStaffAttendanceToggle({ status: 'Booked' }, undefined)).toBe(true);
  });

  it('shows "Unconfirm" for a Booked booking with a staff timestamp (no duplicate revert there)', () => {
    // Booked has no "Undo confirm" revert, so the attendance toggle stays — and
    // the guard (keyed on status Confirmed) must not suppress it.
    expect(
      canShowStaffAttendanceToggle(
        { status: 'Booked', staff_attendance_confirmed_at: '2026-06-09T10:00:00' },
        'Booked',
      ),
    ).toBe(true);
  });

  it('hides the toggle for walk-ins and in-progress/terminal statuses', () => {
    expect(canShowStaffAttendanceToggle({ status: 'Booked', source: 'walk-in' }, undefined)).toBe(false);
    for (const status of ['Cancelled', 'No-Show', 'Completed', 'Seated'] as const) {
      expect(canShowStaffAttendanceToggle({ status }, undefined)).toBe(false);
    }
  });
});

/**
 * R21-1 / web F18. The gate this replaced was "not Paid and not Refunded", which
 * left Send payment link / Record cash / Waive on every booking whose deposit was
 * 'Not Required'. Since web `491832ca` the route answers 409 `invalid_state` for
 * the last two, so the statuses below are exactly the ones the server will accept.
 */
describe('hasSettleableDeposit', () => {
  it('is true only for Pending and Failed', () => {
    expect(hasSettleableDeposit('Pending')).toBe(true);
    expect(hasSettleableDeposit('Failed')).toBe(true);
  });

  it('is false for a deposit that was never required', () => {
    // The case that made this necessary: recording cash here used to write
    // 'Paid' with a zero amount beside a real outstanding balance.
    expect(hasSettleableDeposit('Not Required')).toBe(false);
  });

  it('is false for settled and card-hold states', () => {
    for (const status of ['Paid', 'Waived', 'Refunded', 'Charged', 'Card Held']) {
      expect(hasSettleableDeposit(status)).toBe(false);
    }
  });

  it('is false when the row carries no deposit status at all', () => {
    expect(hasSettleableDeposit(null)).toBe(false);
    expect(hasSettleableDeposit(undefined)).toBe(false);
    expect(hasSettleableDeposit('')).toBe(false);
  });
});

describe('depositPillWord (live round 27 Nov 2026)', () => {
  it('says Payment for a pay-in-full booking and Deposit otherwise, or from an older server', () => {
    expect(depositPillWord({ deposit_word: 'payment' })).toBe('Payment');
    expect(depositPillWord({ deposit_word: 'deposit' })).toBe('Deposit');
    expect(depositPillWord({ deposit_word: null })).toBe('Deposit');
    expect(depositPillWord({})).toBe('Deposit');
  });

  it("takes the server's money_display word first (codebase health plan §2.5)", () => {
    expect(depositPillWord({ deposit_word: 'deposit', money_display: { v: 1, word: 'payment' } })).toBe('Payment');
    expect(depositPillWord({ deposit_word: 'payment', money_display: { v: 1, word: 'deposit' } })).toBe('Deposit');
    // No word in the block (no money asked for), or a block this build cannot read: the older field.
    expect(depositPillWord({ deposit_word: 'payment', money_display: { v: 1, word: null } })).toBe('Payment');
    expect(depositPillWord({ deposit_word: 'payment', money_display: { v: 2, word: 'deposit' } })).toBe('Payment');
  });
});
