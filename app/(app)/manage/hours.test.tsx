/**
 * Business hours screen — "Save anyway?" 409 acknowledge flow (Availability High).
 *
 * Narrowing opening hours can orphan upcoming bookings; the route replies 409
 * `{ requires_confirmation, message }`. The screen must surface an armed
 * ConfirmSheet and re-save with `{ acknowledge: true }` on confirm. (Hook-level
 * query-param threading is covered by useAcknowledgeHoursFlow.test.)
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { ApiError } from '@/lib/api/client';

// Heavy children — replace with light stubs. The OpeningHoursEditor stub exposes
// a button that fires onChange so the draft becomes dirty (Save enabled).
const mockSeededDrafts: Record<string, unknown>[] = [];
jest.mock('@/components/manage/OpeningHoursEditor', () => {
  const { Pressable, Text } = require('react-native');
  return {
    OpeningHoursEditor: ({
      value,
      onChange,
    }: {
      value: Record<string, unknown>;
      onChange: (v: unknown) => void;
    }) => {
      mockSeededDrafts.push(value);
      return (
        <>
          <Pressable onPress={() => onChange({ ...value, '1': { periods: [{ open: '10:00', close: '17:00' }] } })}>
            <Text>edit-hours</Text>
          </Pressable>
          <Pressable onPress={() => onChange({ ...value, '1': { periods: [{ open: '09:00', close: '20:00' }] } })}>
            <Text>open-late</Text>
          </Pressable>
          {/* Every day unticked (QA SCH-F4). */}
          <Pressable
            onPress={() =>
              onChange(Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((k) => [k, { closed: true }])))
            }
          >
            <Text>close-all</Text>
          </Pressable>
        </>
      );
    },
  };
});
jest.mock('@/components/manage/AvailabilityBlocksSection', () => ({
  AvailabilityBlocksSection: () => null,
}));

// Stack.Screen reads a navigator route via useRoute — stub it to render nothing.
// `useLocalSearchParams` feeds the clock button's `?date=`; `useRouter` the
// hours-mismatch advice's button (R33).
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: jest.fn() }),
}));

// The roster behind the after-save advice (R33-5); empty here.
jest.mock('@/lib/queries/usePractitioners', () => ({
  usePractitioners: () => ({ data: mockRoster }),
}));
let mockRoster: { practitioners: unknown[] } | undefined;
const mockOpenCalendars = jest.fn();
jest.mock('@/lib/queries/useOpenCalendarsForLonger', () => ({
  useOpenCalendarsForLonger: () => ({ mutateAsync: mockOpenCalendars, isPending: false }),
}));

// Render Sheet children inline (avoids gesture-handler/Modal) when visible.
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement(View, props, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

const mockUpdateMutateAsync = jest.fn();
jest.mock('@/lib/queries/useVenueSettings', () => ({
  // The collective note's hook: outside a collective here.
  useFeatureFlags: () => ({ data: undefined }),
  useUpdateOpeningHours: () => ({ mutateAsync: mockUpdateMutateAsync, isPending: false }),
}));

const mockVenue = {
  current_user_role: 'admin',
  opening_hours: { '1': { periods: [{ open: '09:00', close: '17:00' }] } },
};
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, isLoading: false, refetch: jest.fn() }),
}));

import BusinessHoursScreen from '@/app/(app)/manage/hours';

async function press(getEl: () => Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(getEl());
  });
}

beforeEach(() => {
  mockUpdateMutateAsync.mockReset();
  mockSeededDrafts.length = 0;
  mockRoster = undefined;
  mockOpenCalendars.mockReset();
});

describe('Business hours — the week the editor is given', () => {
  it('seeds all seven days, a stored partial map filled in as closed', async () => {
    /**
     * The venue row carries Monday only. A partial map is read two ways
     * downstream — the booking engine treats a missing weekday as closed, the
     * calendar-hours editor as "no business hours set" — so the screen seeds
     * (and therefore saves) the full week, as the web's `getDayConfig` +
     * `toOpeningHours` do.
     */
    await render(<BusinessHoursScreen />);

    const seeded = mockSeededDrafts[0]!;
    expect(Object.keys(seeded).sort()).toEqual(['0', '1', '2', '3', '4', '5', '6']);
    expect(seeded['1']).toEqual({ periods: [{ open: '09:00', close: '17:00' }] });
    expect(seeded['0']).toEqual({ closed: true });
  });
});

/** Clients book only where the business and a calendar are both open (UX audit AS-4). */
describe('Business hours — opened for longer', () => {
  const hannah = {
    id: 'cal-1',
    name: 'Hannah',
    is_active: true,
    sort_order: 0,
    working_hours: { '1': [{ start: '09:00', end: '17:00' }] },
  };
  const sam = { ...hannah, id: 'cal-2', name: 'Sam', working_hours: { '1': [{ start: '09:00', end: '15:00' }] } };

  async function openLate() {
    mockUpdateMutateAsync.mockResolvedValue({});
    await render(<BusinessHoursScreen />);
    await press(() => screen.getByText('open-late'));
    await press(() => screen.getByText('Save opening hours'));
  }

  it('says clients cannot book the longer hours yet, and opens the calendar on one tap', async () => {
    mockRoster = { practitioners: [hannah] };
    mockOpenCalendars.mockResolvedValue({ saved: ['cal-1'], failed: [] });
    await openLate();
    expect(
      screen.getByText('Your calendar is still open 09:00 to 17:00 on Monday, so clients cannot book your longer hours.'),
    ).toBeTruthy();
    expect(mockOpenCalendars).not.toHaveBeenCalled();
    await press(() => screen.getByText('Also open my calendar until 20:00'));
    expect(mockOpenCalendars).toHaveBeenCalledWith([expect.objectContaining({ id: 'cal-1' })]);
    expect(screen.getByText('Done. Your calendar is open for your longer hours, so clients can book them.')).toBeTruthy();
  });

  it('leaves a calendar that already finished early unticked', async () => {
    mockRoster = { practitioners: [hannah, sam] };
    await openLate();
    const checked = screen.getAllByRole('checkbox').map((c) => c.props.accessibilityState.checked);
    expect(checked).toEqual([true, false]);
    expect(screen.getByText('Also open Hannah until 20:00')).toBeTruthy();
  });

  it('says which calendar was not changed, and offers to try again', async () => {
    mockRoster = { practitioners: [hannah] };
    mockOpenCalendars.mockResolvedValue({ saved: [], failed: [{ id: 'cal-1', name: 'Hannah', message: 'No signal.' }] });
    await openLate();
    await press(() => screen.getByText('Also open my calendar until 20:00'));
    expect(screen.getByText('Hannah: No signal.')).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
  });

  it('offers nothing when the hours got shorter', async () => {
    mockRoster = { practitioners: [hannah] };
    mockUpdateMutateAsync.mockResolvedValue({});
    await render(<BusinessHoursScreen />);
    await press(() => screen.getByText('edit-hours'));
    await press(() => screen.getByText('Save opening hours'));
    expect(screen.queryByText('Leave as they are')).toBeNull();
  });
});

describe('Business hours — Save anyway? (409)', () => {
  it('confirms then re-saves opening hours with acknowledge:true', async () => {
    mockUpdateMutateAsync
      .mockRejectedValueOnce(
        new ApiError('conflict', 409, {
          requires_confirmation: true,
          message: '3 bookings fall outside the new hours.',
        }),
      )
      .mockResolvedValueOnce({ opening_hours: {} });

    await render(<BusinessHoursScreen />);

    // Make the draft dirty so the Save button enables.
    await press(() => screen.getByText('edit-hours'));
    await press(() => screen.getByText('Save opening hours'));

    // Armed confirm with the server message; first save attempt had no acknowledge.
    expect(screen.getByText('Save these hours anyway?')).toBeTruthy();
    expect(screen.getByText('3 bookings fall outside the new hours.')).toBeTruthy();
    expect(mockUpdateMutateAsync.mock.calls[0][0].acknowledge).toBeUndefined();

    // Confirm → re-save carries acknowledge:true.
    await press(() => screen.getByText('Save anyway'));
    expect(mockUpdateMutateAsync).toHaveBeenCalledTimes(2);
    expect(mockUpdateMutateAsync.mock.calls[1][0].acknowledge).toBe(true);
  });
});

describe('Business hours — closing every day (QA SCH-F4)', () => {
  it('asks "Close every day?" before saving a week with no open day, and saves nothing on cancel', async () => {
    mockUpdateMutateAsync.mockResolvedValue({ opening_hours: {} });
    await render(<BusinessHoursScreen />);
    await press(() => screen.getByText('close-all'));
    await press(() => screen.getByText('Save opening hours'));
    expect(screen.getByText('Close every day?')).toBeTruthy();
    expect(mockUpdateMutateAsync).not.toHaveBeenCalled();
  });

  it('saves once confirmed, and says the business is now closed every day', async () => {
    mockUpdateMutateAsync.mockResolvedValue({ opening_hours: {} });
    await render(<BusinessHoursScreen />);
    await press(() => screen.getByText('close-all'));
    await press(() => screen.getByText('Save opening hours'));
    await press(() => screen.getByText('Save anyway'));
    expect(mockUpdateMutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Your business is now closed every day/)).toBeTruthy();
  });

  it('does not ask when a day is still open', async () => {
    mockUpdateMutateAsync.mockResolvedValue({ opening_hours: {} });
    await render(<BusinessHoursScreen />);
    await press(() => screen.getByText('edit-hours'));
    await press(() => screen.getByText('Save opening hours'));
    expect(screen.queryByText('Close every day?')).toBeNull();
    expect(mockUpdateMutateAsync).toHaveBeenCalledTimes(1);
  });
});
