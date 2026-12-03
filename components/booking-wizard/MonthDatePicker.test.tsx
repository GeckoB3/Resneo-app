import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

// A phone by default; the wide-window tests below change it per test.
const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

import { MONTH_PICKER_MAX_WIDTH, MonthDatePicker, dateCellLabel } from '@/components/booking-wizard/MonthDatePicker';

/**
 * Press a control and flush the resulting state update — the day cells and
 * shortcuts are Pressables whose handlers re-render on a microtask, so each
 * press must settle before the next assertion reads fresh state.
 */
async function press(getEl: () => Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(getEl());
  });
}

// June 2026: `today` (the 18th) is in-month so days 18-30 are selectable.
const baseProps = {
  monthAnchor: '2026-06-01',
  onChangeMonth: jest.fn(),
  today: '2026-06-18',
  selectedDate: '2026-06-18',
  onSelectDate: jest.fn(),
  availableDates: null,
  onContinue: jest.fn(),
};

describe('MonthDatePicker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('has no Phone / Walk-in source switcher', async () => {
    await render(
      <MonthDatePicker
        {...baseProps}
        weekShortcuts
        source="walk-in"
        timeZone="Europe/London"
        onStartNow={jest.fn()}
      />,
    );
    // The removed Segmented control rendered "Phone" / "Walk-in" option labels.
    expect(screen.queryByText('Phone')).toBeNull();
    expect(screen.queryByText('Walk-in')).toBeNull();
  });

  it('renders +N wk shortcuts without a date sub-label', async () => {
    await render(<MonthDatePicker {...baseProps} weekShortcuts />);
    expect(screen.getByText('+2 wk')).toBeTruthy();
    expect(screen.getByText('+6 wk')).toBeTruthy();
    // The label is exactly "In N weeks" — no trailing ", <date>" — so the button
    // carries no date text.
    expect(screen.getByLabelText('In 2 weeks')).toBeTruthy();
    expect(screen.queryByLabelText(/In 2 weeks,/)).toBeNull();
  });

  it('keeps the Continue action present (reachable below the scrollable calendar)', async () => {
    await render(<MonthDatePicker {...baseProps} weekShortcuts />);
    expect(screen.getByText('Continue')).toBeTruthy();
  });

  it('hides "Start Now" for phone bookings', async () => {
    await render(<MonthDatePicker {...baseProps} source="phone" onStartNow={jest.fn()} />);
    expect(screen.queryByText('Start Now')).toBeNull();
  });

  it('shows "Start Now" for a walk-in and fires onStartNow with today', async () => {
    const onStartNow = jest.fn();
    await render(
      <MonthDatePicker
        {...baseProps}
        source="walk-in"
        timeZone="Europe/London"
        onStartNow={onStartNow}
      />,
    );
    await press(() => screen.getByText('Start Now'));
    expect(onStartNow).toHaveBeenCalledTimes(1);
    expect(onStartNow).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it('selects a tapped day and jumps months from a week shortcut', async () => {
    await render(<MonthDatePicker {...baseProps} weekShortcuts />);

    await press(() => screen.getByLabelText(`${dateCellLabel('2026-06-20')}`));
    expect(baseProps.onSelectDate).toHaveBeenCalledWith('2026-06-20');

    // +2 weeks from 2026-06-18 = 2026-07-02 → page the calendar and select it.
    await press(() => screen.getByText('+2 wk'));
    expect(baseProps.onChangeMonth).toHaveBeenCalledWith('2026-07-02');
    expect(baseProps.onSelectDate).toHaveBeenCalledWith('2026-07-02');
  });
});

/**
 * R20-3 — a FAILED month lookup must not look like a loading one.
 *
 * `availableDates: null` means "no constraint known", which leaves every date
 * selectable. That is right while loading, and was silently also what an error
 * produced: the grid rendered with nothing marked, which reads as "every date is
 * fine" — a confident answer the app has no basis for. It matters now that web's
 * Stage 7 makes these routes fail closed (503) instead of returning a 200 with
 * dates quietly missing.
 */
describe('MonthDatePicker — failed lookup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('replaces the calendar with a retry instead of an unmarked grid', async () => {
    const onRetry = jest.fn();
    await render(
      <MonthDatePicker {...baseProps} isError errorMessage="Try again shortly." onRetry={onRetry} />,
    );

    expect(screen.getByText("Couldn't check availability")).toBeTruthy();
    expect(screen.getByText('Try again shortly.')).toBeTruthy();
    // The grid is gone — no day cells, and no availability hint implying we know.
    expect(screen.queryByText('Green dates have open times for this service.')).toBeNull();

    await press(() => screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("prefers the server's own copy, and falls back when there is none", async () => {
    await render(<MonthDatePicker {...baseProps} isError onRetry={jest.fn()} />);
    expect(screen.getByText('Could not load which dates are free.')).toBeTruthy();
  });

  it('keeps the walk-in shortcut reachable — it bypasses availability entirely', async () => {
    const onStartNow = jest.fn();
    await render(
      <MonthDatePicker
        {...baseProps}
        isError
        onRetry={jest.fn()}
        source="walk-in"
        onStartNow={onStartNow}
        timeZone="Europe/London"
      />,
    );

    expect(screen.getByText('Start Now')).toBeTruthy();
    await press(() => screen.getByText('Start Now'));
    expect(onStartNow).toHaveBeenCalled();
  });

  it('still renders the grid while merely loading', async () => {
    await render(<MonthDatePicker {...baseProps} isLoading />);
    expect(screen.queryByText("Couldn't check availability")).toBeNull();
    expect(screen.getByText('Continue')).toBeTruthy();
  });
});

describe('MonthDatePicker on a wide window', () => {
  afterEach(() => {
    mockWindow.width = 390;
    mockWindow.height = 844;
  });

  // A tablet in landscape: the picker column is capped so the six weeks, the
  // shortcuts and Continue fit the screen instead of scrolling off it.
  it('caps its column width on a tablet in landscape', async () => {
    mockWindow.width = 1366;
    mockWindow.height = 1024;
    await render(<MonthDatePicker {...baseProps} weekShortcuts />);
    const column = screen.getByTestId('month-picker-column');
    expect(StyleSheet.flatten(column.props.style)).toMatchObject({
      maxWidth: MONTH_PICKER_MAX_WIDTH,
      alignSelf: 'center',
      flex: 1,
    });
  });

  it('leaves a phone uncapped', async () => {
    await render(<MonthDatePicker {...baseProps} />);
    const column = screen.getByTestId('month-picker-column');
    expect(StyleSheet.flatten(column.props.style).maxWidth).toBeUndefined();
  });
});

/**
 * E-9 (web 2026-09-23): a date with sessions but no places left shows a short
 * label ("Full", "Sold out") and cannot be chosen, rather than looking like a
 * day with nothing on. Callers that pass nothing see no change.
 */
describe('MonthDatePicker: dates with no places left', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const props = {
    ...baseProps,
    selectedDate: null,
    availableDates: new Set(['2026-06-20']),
  };

  it('labels a full date and refuses a tap on it', async () => {
    await render(
      <MonthDatePicker
        {...props}
        unavailableDates={new Set(['2026-06-22'])}
        unavailableLegend="Full: every place on that date is taken."
      />,
    );

    const full = screen.getByLabelText(`${dateCellLabel('2026-06-22')}, full`);
    expect(full.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('Full')).toBeTruthy();
    expect(screen.getByText('Full: every place on that date is taken.')).toBeTruthy();

    await press(() => screen.getByLabelText(`${dateCellLabel('2026-06-22')}, full`));
    expect(baseProps.onSelectDate).not.toHaveBeenCalled();

    await press(() => screen.getByLabelText(`${dateCellLabel('2026-06-20')}, available`));
    expect(baseProps.onSelectDate).toHaveBeenCalledWith('2026-06-20');
  });

  it('uses the given label, and leaves past dates and open dates alone', async () => {
    await render(
      <MonthDatePicker
        {...props}
        unavailableDates={new Set(['2026-06-10', '2026-06-20', '2026-06-25'])}
        unavailableLabel="Sold out"
      />,
    );

    expect(screen.getByLabelText(`${dateCellLabel('2026-06-25')}, sold out`)).toBeTruthy();
    // An open date always wins; a past date is just past.
    expect(screen.getByLabelText(`${dateCellLabel('2026-06-20')}, available`)).toBeTruthy();
    expect(screen.getByLabelText(`${dateCellLabel('2026-06-10')}`)).toBeTruthy();
    expect(screen.getAllByText('Sold out')).toHaveLength(1);
  });

  it('shows no legend when the month has no such date, and nothing new when none are passed', async () => {
    await render(
      <MonthDatePicker
        {...props}
        unavailableDates={new Set(['2026-07-02'])}
        unavailableLegend="Full: every place on that date is taken."
      />,
    );
    expect(screen.queryByText('Full: every place on that date is taken.')).toBeNull();

    await render(<MonthDatePicker {...props} />);
    expect(screen.queryByText('Full')).toBeNull();
    expect(screen.getByLabelText(`${dateCellLabel('2026-06-22')}`).props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe("the days of the months either side", () => {
  it('are left blank, so a free day there never looks closed (release checklist, 27 Nov 2026)', async () => {
    // June 2026 starts on a Monday and ends on a Tuesday: the grid's last rows are July's days.
    await render(<MonthDatePicker {...baseProps} availableDates={new Set(['2026-06-20', '2026-07-01'])} />);
    expect(screen.getByLabelText(`${dateCellLabel('2026-06-20')}, available`)).toBeTruthy();
    expect(screen.queryByLabelText(/^2026-07-01/)).toBeNull();
    expect(screen.queryByLabelText(/^2026-05-31/)).toBeNull();
  });
});

describe('dateCellLabel (found on a phone, 3 Dec 2026)', () => {
  it('says the day as a person would, not the ISO date', () => {
    expect(dateCellLabel('2026-12-04')).toBe('Friday 4 December');
    expect(dateCellLabel('2026-06-20')).toBe('Saturday 20 June');
    expect(dateCellLabel('2028-02-29')).toBe('Tuesday 29 February');
  });
});
