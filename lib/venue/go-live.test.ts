import {
  currencyWords,
  goLiveState,
  hasOpeningHours,
  pricesLine,
  switchCurrencyLabel,
} from '@/lib/venue/go-live';

const OPEN_MONDAY = { '1': { periods: [{ open: '09:00', close: '17:00' }] } };

function status(partial: Partial<Parameters<typeof goLiveState>[0] & object> = {}) {
  return {
    is_admin: true,
    onboarding_completed: false,
    profile_complete: true,
    availability_set: true,
    guest_booking_ready: true,
    ...partial,
  };
}

describe('hasOpeningHours', () => {
  it('needs one open day with a period', () => {
    expect(hasOpeningHours(OPEN_MONDAY)).toBe(true);
    expect(hasOpeningHours({ '0': { closed: true }, '1': { closed: true } })).toBe(false);
    expect(hasOpeningHours({ '1': { periods: [] } })).toBe(false);
    expect(hasOpeningHours(null)).toBe(false);
    expect(hasOpeningHours(undefined)).toBe(false);
  });
});

describe('goLiveState (the web bar: profile, opening hours, one calendar)', () => {
  it('is ready when all three are done', () => {
    expect(goLiveState(status(), OPEN_MONDAY)).toEqual({ show: true, missing: [], ready: true, bookable: true });
  });

  it('lists what is missing, each with the app screen that does it', () => {
    const state = goLiveState(status({ profile_complete: false, availability_set: false }), null);
    expect(state.ready).toBe(false);
    expect(state.missing.map((m) => [m.label, m.route])).toEqual([
      ['Add your business name and address', '/manage/venue-profile'],
      ['Set your opening hours', '/manage/hours'],
      ['Add a calendar', '/availability?tab=team'],
    ]);
  });

  it('asks for something to book, in the business\'s own terms, without holding Go live back (AS-1)', () => {
    const empty = goLiveState(status({ guest_booking_ready: false }), OPEN_MONDAY);
    expect(empty).toMatchObject({ ready: true, bookable: false });
    expect(empty.missing.map((m) => [m.label, m.route])).toEqual([
      ['Add your first service', '/manage/services?setup=ai'],
    ]);
    const classes = goLiveState(status({ guest_booking_ready: false, booking_model: 'class_session' }), OPEN_MONDAY);
    expect(classes.missing.map((m) => [m.label, m.route])).toEqual([['Add your first class', '/classes']]);
    // An older server that does not say is not accused of an empty page.
    expect(goLiveState(status({ guest_booking_ready: undefined }), OPEN_MONDAY)).toMatchObject({
      bookable: true,
      missing: [],
    });
  });

  it('is hidden once set-up is finished, for team members, and before the status loads', () => {
    expect(goLiveState(status({ onboarding_completed: true }), OPEN_MONDAY).show).toBe(false);
    expect(goLiveState(status({ is_admin: false }), OPEN_MONDAY).show).toBe(false);
    expect(goLiveState(undefined, OPEN_MONDAY).show).toBe(false);
  });
});

describe('currency words', () => {
  it('names the currency in words and code', () => {
    expect(currencyWords('GBP')).toBe('pounds (GBP)');
    expect(currencyWords('EUR')).toBe('euros (EUR)');
    expect(pricesLine('GBP')).toBe('Prices will be in pounds (GBP).');
    expect(pricesLine('EUR')).toBe('Prices will be in euros (EUR).');
    expect(switchCurrencyLabel('GBP')).toBe('Use euros (EUR) instead');
  });
});
