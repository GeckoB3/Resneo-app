import { columnHoursLabel } from '@/lib/calendar/column-hours-label';

const nine22 = [{ start: '09:00:00', end: '22:00:00' }];
const open918 = { kind: 'open' as const, periods: [{ start: 540, end: 1080 }] };

describe('columnHoursLabel (AP-14, web parity)', () => {
  it('shows the bookable hours, with both sets said when they differ', () => {
    expect(columnHoursLabel(nine22, open918)).toEqual({
      label: '09:00–18:00',
      title: 'Calendar hours 09:00–22:00. Business open 09:00–18:00.',
    });
  });

  it('shows the hours alone when they sit inside the business hours', () => {
    expect(columnHoursLabel([{ start: '10:00', end: '17:00' }], open918)).toEqual({ label: '10:00–17:00' });
  });

  it('says Closed when the calendar is not working', () => {
    expect(columnHoursLabel([], open918)).toEqual({ label: 'Closed' });
    expect(columnHoursLabel(null)).toEqual({ label: 'Closed' });
  });

  it('says Closed (outside business hours) when none of its hours are open', () => {
    expect(columnHoursLabel([{ start: '19:00', end: '22:00' }], open918)).toEqual({
      label: 'Closed (outside business hours)',
      title: 'Calendar hours 19:00–22:00. Business open 09:00–18:00.',
    });
    expect(columnHoursLabel(nine22, { kind: 'closed' })).toEqual({
      label: 'Closed (outside business hours)',
      title: 'Calendar hours 09:00–22:00. The business is closed on this day.',
    });
  });

  it('sets no limit when the business hours are not known', () => {
    expect(columnHoursLabel(nine22, { kind: 'unknown' })).toEqual({ label: '09:00–22:00' });
    expect(columnHoursLabel(nine22)).toEqual({ label: '09:00–22:00' });
  });

  it('handles split shifts and split opening', () => {
    expect(
      columnHoursLabel(
        [
          { start: '13:00', end: '17:00' },
          { start: '09:00', end: '12:00' },
        ],
        { kind: 'open', periods: [{ start: 600, end: 960 }] },
      ),
    ).toEqual({ label: '10:00–12:00, 13:00–16:00', title: 'Calendar hours 09:00–12:00, 13:00–17:00. Business open 10:00–16:00.' });
  });
});
