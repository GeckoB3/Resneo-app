/**
 * Characterisation test for the diary screen (codebase health plan 5.5), written before its drag
 * commits, linked-calendar wiring and day model move out of `app/(app)/(tabs)/index.tsx`.
 *
 * The grids are stubbed: each records the props it was handed, so the test reads which grid the
 * screen draws for a scope and drives the drag callbacks (`onDragReschedule`, `onDragResize`,
 * `onDragMoveToColumn`, `onDragColumnReject`) directly, as a finished gesture would. What is pinned
 * is what the screen does with them: the reschedule and visit-schedule requests, and the toasts.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { CalendarGridBooking, CalendarGridResponse } from '@/types/calendar-grid';
import type { Practitioner } from '@/types/practitioner';

const DAY = '2030-01-07';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(() => Promise.resolve()),
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
// Every mocked hook answers with the same object each render, as the real ones do between fetches:
// a fresh object per render would re-run the screen's effects without end.
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
const mockParams = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));
// The week and month swipe: its detector needs reanimated's native event hook.
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, track: jest.fn() }));
jest.mock('@/lib/dates/use-venue-today', () => ({ useVenueToday: () => '2030-01-07' }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/providers/VenueProvider', () => {
  const { mergeVenueTerminology } = jest.requireActual('@/lib/booking/terminology');
  const value = {
    venue: { id: 'v1', name: 'Studio', timezone: 'Europe/London', currency: 'GBP', opening_hours: null },
    terminology: mergeVenueTerminology(null),
    pricingTier: 'appointments',
    bookingModel: 'unified_scheduling',
    featureFlags: null,
  };
  return { useVenueContext: () => value, useOptionalVenueContext: () => value };
});
jest.mock('@/providers/LinkedVenueProvider', () => {
  const value = {
    ownerVenueId: null,
    ownerPractitionerId: null,
    setOwnerVenueId: jest.fn(),
    clearOwnerVenue: jest.fn(),
    reconcileOwnerVenue: jest.fn(),
  };
  return { useLinkedVenueContext: () => value };
});
jest.mock('@/components/calendar/offline/CalendarOfflineGate', () => ({
  CalendarOfflineGate: ({ live: Live }: { live: () => ReactNode }) => <Live />,
}));

// The data the screen reads.
let mockPractitioners: Practitioner[] = [];
let mockGridResult: Record<string, unknown> = {};
let mockPractitionersResult: Record<string, unknown> = {};
const mockGridArgs: Record<string, unknown>[] = [];
jest.mock('@/lib/queries/useCalendarGrid', () => ({
  useCalendarGrid: (args: Record<string, unknown>) => {
    mockGridArgs.push(args);
    return mockGridResult;
  },
}));
jest.mock('@/lib/queries/useSchedule', () => {
  const value = { data: [], isLoading: false, isError: false, refetch: jest.fn() };
  return { useSchedule: () => value };
});
jest.mock('@/lib/queries/usePractitioners', () => ({ usePractitioners: () => mockPractitionersResult }));
jest.mock('@/lib/queries/useLinkedCalendar', () => {
  const linked = { data: { venues: [] }, isLoading: false, isError: false, refetch: jest.fn() };
  const update = { mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false };
  return {
    ...jest.requireActual('@/lib/queries/useLinkedCalendar'),
    useLinkedCalendar: () => linked,
    useUpdateLinkedBooking: () => update,
  };
});

// The writes a drag makes.
const mockReschedule = jest.fn();
const mockVisitSchedule = jest.fn();
const mockRescheduleHook = { mutateAsync: mockReschedule, mutate: jest.fn(), isPending: false };
const mockVisitScheduleHook = { mutateAsync: mockVisitSchedule, mutate: jest.fn(), isPending: false };
jest.mock('@/lib/queries/useBookingMutations', () => ({
  ...jest.requireActual('@/lib/queries/useBookingMutations'),
  useRescheduleBookingById: () => mockRescheduleHook,
}));
jest.mock('@/lib/queries/useVisitMutations', () => ({
  ...jest.requireActual('@/lib/queries/useVisitMutations'),
  useVisitScheduleById: () => mockVisitScheduleHook,
}));

// The grids: record their props, draw a marker.
const mockGridProps: Record<string, Record<string, unknown>[]> = {};
function mockGridStub(name: string) {
  return (props: Record<string, unknown>) => {
    (mockGridProps[name] ??= []).push(props);
    const { Text: RNText } = require('react-native');
    return <RNText>{`grid:${name}`}</RNText>;
  };
}
jest.mock('@/components/calendar/CalendarDayGrid', () => ({
  ...jest.requireActual('@/components/calendar/CalendarDayGrid'),
  CalendarDayGrid: mockGridStub('CalendarDayGrid'),
}));
jest.mock('@/components/calendar/AllCalendarsDayGrid', () => ({ AllCalendarsDayGrid: mockGridStub('AllCalendarsDayGrid') }));
jest.mock('@/components/calendar/WeekGrid', () => ({ WeekGrid: mockGridStub('WeekGrid') }));
jest.mock('@/components/calendar/WeekMatrixGrid', () => ({ WeekMatrixGrid: mockGridStub('WeekMatrixGrid') }));
jest.mock('@/components/calendar/MonthGrid', () => ({ MonthGrid: mockGridStub('MonthGrid') }));
jest.mock('@/components/linked/LinkedVenueCalendarGrid', () => ({ LinkedVenueCalendarGrid: () => null }));
jest.mock('@/components/linked/LinkedVenueWeekGrid', () => ({ LinkedVenueWeekGrid: () => null }));
jest.mock('@/components/bookings/BookingDetailSheet', () => ({ BookingDetailSheet: () => null }));
jest.mock('@/components/linked/LinkedBookingDetailSheet', () => ({ LinkedBookingDetailSheet: () => null }));
jest.mock('@/components/calendar/BlockEditSheet', () => ({ BlockEditSheet: () => null }));
jest.mock('@/components/calendar/AmendHoursSheet', () => ({ AmendHoursSheet: () => null }));
jest.mock('@/components/calendar/CalendarToolsSheet', () => ({ CalendarToolsSheet: () => null }));
jest.mock('@/components/calendar/MonthPickerSheet', () => ({ MonthPickerSheet: () => null }));
jest.mock('@/components/calendar/diary/DiaryAddSheet', () => ({ DiaryAddSheet: () => null }));
jest.mock('@/components/linked/LinkedSlotSheet', () => ({ LinkedSlotSheet: () => null }));
jest.mock('@/components/calendar/diary/DiaryCrossVenueSheets', () => {
  const { Text: RNText } = require('react-native');
  return {
    DiaryCrossVenueSheets: (p: { crossVenueMove: unknown }) =>
      p.crossVenueMove ? <RNText>{`crossVenueMove ${JSON.stringify(p.crossVenueMove)}`}</RNText> : null,
  };
});
jest.mock('@/components/calendar/diary/DiaryMoveNoticeSheet', () => {
  const { Text: RNText } = require('react-native');
  return {
    DiaryMoveNoticeSheet: (p: { moveNotice: unknown }) =>
      p.moveNotice ? <RNText>{`moveNotice ${JSON.stringify(p.moveNotice)}`}</RNText> : null,
  };
});

import CalendarScreen from '@/app/(app)/(tabs)/index';

function calendar(id: string, name: string, sort: number): Practitioner {
  return { id, name, sort_order: sort, is_active: true } as Practitioner;
}

function bar(overrides: Partial<CalendarGridBooking> & { id: string }): CalendarGridBooking {
  return {
    guestName: 'Ada Lovelace',
    serviceName: 'Cut',
    startTime: '10:00',
    endTime: '11:00',
    status: 'Booked',
    ...overrides,
  } as CalendarGridBooking;
}

function grid(byCalendar: Record<string, CalendarGridBooking[]>): CalendarGridResponse {
  return {
    calendars: mockPractitioners.map((p) => ({
      calendarId: p.id,
      calendarName: p.name,
      dates: [
        {
          date: DAY,
          workingHours: [{ start: '09:00', end: '17:00' }],
          bookings: byCalendar[p.id] ?? [],
          blocks: [],
          sessions: [],
        },
      ],
    })),
  } as CalendarGridResponse;
}

function lastProps(name: string): Record<string, unknown> {
  const list = mockGridProps[name] ?? [];
  if (list.length === 0) throw new Error(`${name} was not drawn`);
  return list[list.length - 1]!;
}

let mockClient: QueryClient | null = null;
async function renderDiary() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  mockClient = client;
  await render(
    <QueryClientProvider client={client}>
      <CalendarScreen />
    </QueryClientProvider>,
  );
}

async function drive(name: string, prop: string, ...args: unknown[]) {
  const fn = lastProps(name)[prop] as ((...a: unknown[]) => void) | undefined;
  if (!fn) throw new Error(`${name} has no ${prop}`);
  await act(async () => {
    fn(...args);
    await Promise.resolve();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

afterEach(() => {
  // No timers left behind: the cache's own clean-up would hold jest open.
  mockClient?.clear();
  mockClient = null;
});

beforeEach(() => {
  for (const k of Object.keys(mockGridProps)) delete mockGridProps[k];
  mockGridArgs.length = 0;
  mockReschedule.mockReset().mockResolvedValue({});
  mockVisitSchedule.mockReset().mockResolvedValue({ visit_overlaps: [] });
  mockToast.success.mockReset();
  mockToast.error.mockReset();
  mockToast.info.mockReset();
  mockPractitioners = [calendar('cal_a', 'Ann', 0), calendar('cal_b', 'Ben', 1)];
  mockPractitionersResult = { data: { practitioners: mockPractitioners }, isSuccess: true, isLoading: false };
  const data = grid({
    cal_a: [
      bar({ id: 'bk_1' }),
      bar({ id: 'bk_done', startTime: '14:00', endTime: '15:00', status: 'Completed' }),
      bar({ id: 'v_1', startTime: '12:00', endTime: '12:30', serviceName: 'Wash', group_booking_id: 'g_1' } as Partial<CalendarGridBooking> & { id: string }),
      bar({ id: 'v_2', startTime: '12:30', endTime: '13:30', serviceName: 'Colour', group_booking_id: 'g_1' } as Partial<CalendarGridBooking> & { id: string }),
    ],
    cal_b: [bar({ id: 'bk_b', guestName: 'Ben Client', startTime: '09:30', endTime: '10:00' })],
  });
  mockGridResult = { data, isLoading: false, isError: false, isFetching: false, isSuccess: true, refetch: jest.fn() };
});

describe('diary screen: what is drawn', () => {
  it('asks the grid for every calendar over the day, and draws both columns side by side', async () => {
    await renderDiary();
    const args = mockGridArgs[mockGridArgs.length - 1]!;
    expect(args).toMatchObject({ calendarIds: ['cal_a', 'cal_b'], from: DAY, to: DAY, enabled: true });
    const props = lastProps('AllCalendarsDayGrid');
    expect(typeof props.onDragReschedule).toBe('function');
    expect(typeof props.onDragResize).toBe('function');
    expect(typeof props.onDragMoveToColumn).toBe('function');
    expect(screen.queryByText('grid:WeekGrid')).toBeNull();
  });

  it('switches scope: week then month ask the grid for their ranges and draw their grids', async () => {
    await renderDiary();
    await act(async () => {
      fireEvent.press(screen.getByText('Week'));
    });
    expect(mockGridArgs[mockGridArgs.length - 1]).toMatchObject({ from: '2030-01-07', to: '2030-01-13' });
    expect(screen.getByText(/grid:Week(Matrix)?Grid/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('Month'));
    });
    expect(mockGridArgs[mockGridArgs.length - 1]).toMatchObject({ from: '2030-01-01', to: '2030-01-31' });
    expect(screen.getByText('grid:MonthGrid')).toBeTruthy();
  });
});

describe('diary screen: drag commits', () => {
  it('a move keeps the length and defers the client email, then raises the notice', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'bk_1', '10:30');
    expect(mockReschedule).toHaveBeenCalledTimes(1);
    expect(mockReschedule.mock.calls[0]![0]).toEqual({
      bookingId: 'bk_1',
      date: DAY,
      time: '10:30:00',
      endTime: '11:30:00',
      deferGuestNotification: true,
    });
    expect(mockToast.error).not.toHaveBeenCalled();
    // The Notify / Skip prompt for the client.
    expect(screen.getByText(/^moveNotice /)).toBeTruthy();
  });

  it('a move to the same time does nothing', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'bk_1', '10:00');
    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it('a completed booking does not move or resize', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'bk_done', '15:00');
    await drive('AllCalendarsDayGrid', 'onDragResize', 'bk_done', 90);
    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it('a resize keeps the start, sends the new end and skips the client email', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragResize', 'bk_1', 90);
    expect(mockReschedule.mock.calls[0]![0]).toEqual({
      bookingId: 'bk_1',
      date: DAY,
      time: '10:00:00',
      endTime: '11:30:00',
      skipGuestNotification: true,
    });
    // A resize is said in a toast with Undo, not the Notify prompt.
    expect(mockToast.success).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ actionLabel: 'Undo' }));
    expect(screen.queryByText(/^moveNotice /)).toBeNull();
  });

  it('a move to another column reassigns the calendar in the same request', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragMoveToColumn', 'bk_1', '11:00', 'cal_b', 'cal_a');
    expect(mockReschedule.mock.calls[0]![0]).toEqual({
      bookingId: 'bk_1',
      date: DAY,
      time: '11:00:00',
      endTime: '12:00:00',
      practitionerId: 'cal_b',
      deferGuestNotification: true,
    });
  });

  it('a refused move says why in the server words', async () => {
    const { ApiError } = jest.requireActual('@/lib/api/client');
    mockReschedule.mockRejectedValue(new ApiError('That slot is taken.', 409));
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'bk_1', '10:30');
    expect(mockToast.error).toHaveBeenCalledWith('That slot is taken.');
  });

  it('a failed resize without a message says the duration could not change', async () => {
    mockReschedule.mockRejectedValue(new Error('network'));
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragResize', 'bk_1', 90);
    expect(mockToast.error).toHaveBeenCalledWith('Could not change duration. Try again.');
  });

  it('one service of a visit moves alone, through the visit schedule', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'v_2', '13:00');
    expect(mockReschedule).not.toHaveBeenCalled();
    expect(mockVisitSchedule).toHaveBeenCalledTimes(1);
    expect(mockVisitSchedule.mock.calls[0]![0]).toMatchSnapshot();
  });

  it('one service of a visit resizes alone, through the visit schedule', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragResize', 'v_1', 45);
    expect(mockVisitSchedule.mock.calls[0]![0]).toMatchSnapshot();
  });

  it('a refused visit move falls back to its own sentence', async () => {
    mockVisitSchedule.mockRejectedValue(new Error('network'));
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragReschedule', 'v_2', '13:00');
    expect(mockToast.error).toHaveBeenCalledWith('Could not move this visit. Try another time.');
  });

  it('a conflict drop says the time is not available', async () => {
    await renderDiary();
    await drive('AllCalendarsDayGrid', 'onDragConflictReject');
    expect(mockToast.error).toHaveBeenCalledWith("That time isn't available");
  });
});
