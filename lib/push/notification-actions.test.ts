import {
  actionOpensBooking,
  BOOKING_CATEGORY_ACTIONS,
  BOOKING_CATEGORY_ID,
  LEGACY_CONFIRM_ACTION_ID,
  VIEW_ACTION_ID,
} from '@/lib/push/notification-actions';

describe('the booking notification category', () => {
  it('matches the category id the web sends on every staff push', () => {
    expect(BOOKING_CATEGORY_ID).toBe('booking');
  });

  it('offers a single View button and no Confirm, since the button cannot confirm anything', () => {
    expect(BOOKING_CATEGORY_ACTIONS.map((a) => a.identifier)).toEqual([VIEW_ACTION_ID]);
    expect(BOOKING_CATEGORY_ACTIONS.map((a) => a.buttonTitle)).toEqual(['View']);
    expect(JSON.stringify(BOOKING_CATEGORY_ACTIONS)).not.toMatch(/confirm/i);
  });
});

describe('which taps open the booking', () => {
  const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';

  it('opens it for the default tap, a missing action and View', () => {
    expect(actionOpensBooking(DEFAULT, DEFAULT)).toBe(true);
    expect(actionOpensBooking(undefined, DEFAULT)).toBe(true);
    expect(actionOpensBooking(VIEW_ACTION_ID, DEFAULT)).toBe(true);
  });

  it('still only opens the booking for the retired CONFIRM button on phones that registered it', () => {
    expect(actionOpensBooking(LEGACY_CONFIRM_ACTION_ID, DEFAULT)).toBe(true);
  });

  it('ignores any other action (for example a dismiss)', () => {
    expect(actionOpensBooking('expo.modules.notifications.actions.DISMISS', DEFAULT)).toBe(false);
    expect(actionOpensBooking('CANCEL', DEFAULT)).toBe(false);
  });
});
