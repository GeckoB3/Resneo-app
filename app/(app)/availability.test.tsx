/**
 * Calendar availability: what the owner is told with no signal (never "none"), how a reason for time
 * off is stored, and the offers to open the business for longer after a save (UX audit AS-4, SE-14).
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Text as MockText } from 'react-native';

const mockCreate = jest.fn();
const mockPutAmended = jest.fn();
const mockApiFetch = jest.fn();
let mockTab = 'daysoff';
type Query = { data?: unknown; isLoading: boolean; isError: boolean; isPaused: boolean; isRefetching: boolean; error: null; refetch: jest.Mock };
const query = (data: unknown): Query => ({
  data, isLoading: false, isError: false, isPaused: false, isRefetching: false, error: null, refetch: jest.fn(),
});
const NO_SIGNAL: Query = { ...query(undefined), isPaused: true };
const HANNAH = { id: 'h', name: 'Hannah', is_active: true, calendar_type: 'practitioner', working_hours: { '4': [{ start: '09:00', end: '17:00' }] } };
const mockState: Record<string, Query> = {};

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ tab: mockTab }),
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual<object>('@/lib/api/client'),
  apiFetch: (...a: unknown[]) => mockApiFetch(...a),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/lib/queries/useStaffMe', () => ({
  useStaffMe: () => ({ data: { staff: { role: 'admin', linked_calendar_ids: [] } }, isLoading: false }),
}));
jest.mock('@/lib/queries/usePractitioners', () => ({ usePractitioners: () => mockState.calendars }));
jest.mock('@/lib/queries/useAvailabilityBlocks', () => ({ useAvailabilityBlocks: () => ({ data: [] }) }));
jest.mock('@/lib/queries/useAvailabilityManage', () => ({
  usePractitionerLeave: () => mockState.leave,
  useCreateLeave: () => ({ mutateAsync: mockCreate, isPending: false }),
  useUpdateLeave: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteLeave: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useCalendarAmendedHours', () => ({
  useAmendedHours: () => mockState.amended,
  usePutAmendedHours: () => ({ mutateAsync: mockPutAmended, isPending: false }),
  useDeleteAmendedHours: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useOpenBusinessForLonger', () => ({
  useOpenBusinessForLonger: () => ({ mutate: jest.fn(), isPending: false, isSuccess: false }),
  loadBusinessBlocks: () => Promise.resolve([]),
}));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }) }));
jest.mock('@/providers/VenueProvider', () => {
  const week = Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((d) => [d, { periods: [{ open: '09:00', close: '17:00' }] }]));
  return { useVenueContext: () => ({ venue: { timezone: 'Europe/London', opening_hours: week } }) };
});
jest.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('@/components/ui/TimePickerField', () => ({
  TimePickerField: ({ accessibilityLabel, onChange }: { accessibilityLabel: string; onChange: (m: number) => void }) => (
    <MockText onPress={() => onChange(20 * 60)}>{accessibilityLabel}</MockText>
  ),
}));
jest.mock('@/components/availability/BookableCalendarsManager', () => ({ BookableCalendarsManager: () => null }));
jest.mock('@/components/availability/BreaksEditor', () => ({ BreaksEditor: () => null }));
jest.mock('@/components/availability/ScheduleTimelineSheet', () => ({ ScheduleTimelineSheet: () => null }));
jest.mock('@/components/availability/TeamLeaveCalendar', () => ({ TeamLeaveCalendar: () => null }));
jest.mock('@/components/availability/WorkingHoursEditor', () => ({
  WorkingHoursEditor: ({ onSaved }: { onSaved: (h: unknown) => void }) => (
    <MockText onPress={() => onSaved({ '4': [{ start: '09:00', end: '20:00' }] })}>save Hannah</MockText>
  ),
}));

import AvailabilityScreen from '@/app/(app)/availability';

beforeEach(() => {
  jest.clearAllMocks();
  mockTab = 'daysoff';
  mockState.calendars = query({ practitioners: [HANNAH] });
  mockState.leave = query({ periods: [] });
  mockState.amended = query([]);
  mockApiFetch.mockResolvedValue({ practitioners: [HANNAH] });
  mockCreate.mockResolvedValue({});
  mockPutAmended.mockResolvedValue({ updated: 1, calendar_ids: ['h'] });
});
const press = async (label: string) => {
  const found = screen.getAllByText(label);
  await act(async () => {
    fireEvent.press(found[found.length - 1]!);
  });
};

describe('with no signal', () => {
  it('never says there are no calendars', async () => {
    mockState.calendars = NO_SIGNAL;
    await render(<AvailabilityScreen />);
    expect(screen.queryByText('No calendars yet')).toBeNull();
    await press('Try again');
    expect(NO_SIGNAL.refetch).toHaveBeenCalled();
  });

  it('never says there is no time off', async () => {
    mockState.leave = NO_SIGNAL;
    await render(<AvailabilityScreen />);
    expect(screen.queryByText(/^No time off/)).toBeNull();
    expect(screen.getByText('Could not load time off')).toBeTruthy();
  });

  it('says when only the different hours could not be loaded', async () => {
    mockState.amended = NO_SIGNAL;
    await render(<AvailabilityScreen />);
    expect(screen.getByText('Could not load different hours.')).toBeTruthy();
    expect(screen.queryByText(/No time off or different hours/)).toBeNull();
  });
});

it('stores Training as a note the server takes, and lists it by its own name', async () => {
  mockState.leave = query({
    periods: [{ id: 'l1', practitioner_id: 'h', start_date: '2020-01-01', end_date: '2999-01-01', leave_type: 'other', notes: 'Training: Colour course' }],
  });
  await render(<AvailabilityScreen />);
  expect(screen.getByText(/Hannah · Training · Colour course/)).toBeTruthy();
  await press('Add time off or different hours');
  await press('Training');
  await press('Add time off');
  expect(mockCreate.mock.calls[0]![0]).toMatchObject({ practitioner_id: 'h', leave_type: 'other', notes: 'Training' });
});

it('offers longer business hours after a calendar is opened past them, every week', async () => {
  mockTab = 'hours';
  await render(<AvailabilityScreen />);
  await press('save Hannah');
  expect(screen.getByText('Also open the business until 20:00')).toBeTruthy();
});

it('offers them for the dates alone after different hours run past the business', async () => {
  await render(<AvailabilityScreen />);
  await press('Add time off or different hours');
  await press('Working different hours');
  await press('Period 1 close');
  await press('Add different hours');
  expect(mockPutAmended.mock.calls[0]![0]).toMatchObject({ practitioner_id: 'h', periods: [{ start: '09:00', end: '20:00' }] });
  expect(screen.getByText('Also open the business until 20:00')).toBeTruthy();
});

it('offers nothing when the different hours fit inside the business hours', async () => {
  await render(<AvailabilityScreen />);
  await press('Add time off or different hours');
  await press('Working different hours');
  await press('Add different hours');
  expect(mockPutAmended).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Also open the business/)).toBeNull();
});
