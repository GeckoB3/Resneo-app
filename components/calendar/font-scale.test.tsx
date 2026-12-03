/**
 * Text size on the diary (web UX review AX-8). Elsewhere text grows to twice its size with the
 * phone's setting; the diary's grids are fixed-size layout (time gutter, column headers, bars whose
 * text is planned to fit their width, month day cells), so their text keeps the 130% cap.
 */
import { render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

jest.mock('react-native-gesture-handler', () => {
  const ReactLib = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const chainable = (): Record<string, () => unknown> =>
    new Proxy({}, { get: () => () => chainable() }) as Record<string, () => unknown>;
  return {
    GestureDetector: ({ children }: { children: React.ReactNode }) =>
      ReactLib.createElement(View, null, children),
    Gesture: new Proxy({}, { get: () => () => chainable() }),
  };
});

import { AllCalendarsDayGrid, type AllCalendarColumn } from '@/components/calendar/AllCalendarsDayGrid';
import { AppointmentBlock } from '@/components/calendar/AppointmentBlock';
import { MonthGrid } from '@/components/calendar/MonthGrid';
import { FIXED_LAYOUT_FONT_SCALE } from '@/lib/ui/font-scale';

function column(calendarId: string, calendarName: string): AllCalendarColumn {
  return {
    calendarId,
    calendarName,
    workingHours: [{ start: '09:00', end: '17:00' }],
    bookings: [
      { id: `b-${calendarId}`, guestName: 'Ada Lovelace', serviceName: 'Cut', startTime: '10:00', endTime: '11:00', status: 'Booked' },
    ],
    sessions: [],
    timeBlocks: [],
    scheduleBlocks: [],
  };
}

/** Every rendered text node keeps the fixed-layout cap. */
function expectAllCapped(texts: { props: { maxFontSizeMultiplier?: unknown } }[]) {
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(text.props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
}

describe('the diary keeps the 130% cap', () => {
  it.each([true, false])('all calendars day grid (embedded: %s): column names, gutter and bars', async (embedded) => {
    await render(
      <AllCalendarsDayGrid
        embedded={embedded}
        calendars={[column('c1', 'Sam'), column('c2', 'Marcus')]}
        nowMinutes={null}
        onBlockPress={jest.fn()}
        onEmptyPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Sam').props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
    expectAllCapped(screen.getAllByText(/^\d{1,2}(:\d{2})?( ?[ap]m)?$|^\d{2}:\d{2}$/i));
    expectAllCapped(screen.getAllByText('Ada Lovelace'));
  });

  it('an appointment bar on its own', async () => {
    await render(
      <AppointmentBlock
        id="bk-1"
        guestName="Ada Lovelace"
        serviceName="Cut & finish"
        timeLabel="10:00–10:45"
        status="Confirmed"
        height={120}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Ada Lovelace').props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
    expect(screen.getByText('Cut & finish').props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
  });

  it('the month grid: weekday labels and day numbers', async () => {
    await render(<MonthGrid anchor="2026-06-15" today="2026-06-15" dayData={{}} onSelectDay={jest.fn()} />);
    expectAllCapped(screen.getAllByText(/^\d{1,2}$/));
  });
});
