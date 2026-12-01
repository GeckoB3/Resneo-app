import { formatSummaryDate, formatSummaryTime, joinNames } from '@/lib/booking/confirm-summary-format';

describe('confirm summary format', () => {
  it('writes the date, time and names as the review shows them', () => {
    expect(formatSummaryDate('2026-12-04')).toMatch(/^Friday,? 4 December 2026$/);
    expect(formatSummaryTime('14:30:00')).toBe('2:30pm');
    expect(formatSummaryTime('00:05')).toBe('12:05am');
    expect(joinNames(['Steph', 'Amy', 'Bea'])).toBe('Steph, Amy and Bea');
    expect(joinNames(['Steph'])).toBe('Steph');
  });
});
