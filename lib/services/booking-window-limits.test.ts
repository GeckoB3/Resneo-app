import {
  advanceDaysProblem,
  defaultNoticeUnit,
  noticeFieldText,
  noticeHoursProblem,
  noticeHoursTextFromField,
  noticeHoursTextOnUnitSwitch,
} from '@/lib/services/booking-window-limits';

// Owner 1 Dec 2026, BS-10: two years ahead, 30 days of notice, typed in hours or days.
describe('booking window limits', () => {
  it('opens whole days in days', () => {
    expect(defaultNoticeUnit(336)).toBe('days');
    expect(defaultNoticeUnit(36)).toBe('hours');
    expect(defaultNoticeUnit(0)).toBe('hours');
  });

  it('keeps days as hours', () => {
    expect(noticeHoursTextFromField('14', 'days')).toBe('336');
    expect(noticeHoursTextFromField('14', 'hours')).toBe('14');
    expect(noticeHoursTextFromField('', 'days')).toBe('');
    expect(noticeFieldText('336', 'days')).toBe('14');
  });

  it('rounds to a whole day when switched to days', () => {
    expect(noticeHoursTextOnUnitSwitch('36', 'days')).toBe('48');
    expect(noticeHoursTextOnUnitSwitch('48', 'hours')).toBe('48');
  });

  it('accepts 730 days and 720 hours, and refuses more', () => {
    expect(advanceDaysProblem('Book ahead', 730)).toBeNull();
    expect(advanceDaysProblem('Book ahead', 731)).toBe('Book ahead must be 1 to 730 days.');
    expect(noticeHoursProblem('Cancellation notice', 720)).toBeNull();
    expect(noticeHoursProblem('Cancellation notice', 721)).toBe('Cancellation notice must be from 0 hours to 30 days.');
  });
});
