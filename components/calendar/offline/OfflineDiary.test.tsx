/**
 * The saved offline diary on screen (AP-7, UX plan Phase 6): the banner, read only, today and
 * tomorrow, and when the Calendar tab shows it instead of the live diary.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

const mockLoad = jest.fn();
const mockSave = jest.fn(async () => true);
// False: a build without the native encryption (1.3.1 and older).
let mockSupported = true;
jest.mock('@/lib/offline-diary/store', () => ({
  loadOfflineDiary: (...args: unknown[]) => mockLoad(...args),
  saveOfflineDiary: (...args: unknown[]) => mockSave(...(args as [])),
  offlineDiarySiteKey: (id: string | null) => id ?? 'home',
  isOfflineDiarySupported: () => mockSupported,
}));

// False: another tab, or a screen above the tabs, is in front of the Calendar tab.
let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

let mockOffline = true;
jest.mock('@/lib/network/useIsOffline', () => ({ useIsOffline: () => mockOffline }));

jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { id: 'v1', name: 'Aura Studio', timezone: 'Europe/London' } }),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/lib/queries/usePractitioners', () => ({
  usePractitioners: () => ({ data: undefined }),
}));
jest.mock('@/lib/api/client', () => ({
  apiFetch: jest.fn(() => new Promise(() => undefined)),
  ApiError: class ApiError extends Error {},
  isSiteSwitchedError: () => false,
}));

import { CalendarOfflineGate } from '@/components/calendar/offline/CalendarOfflineGate';
import { OfflineDiaryView } from '@/components/calendar/offline/OfflineDiaryView';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { addDaysToDateStr, calendarDateInTimeZone } from '@/lib/dates/venue-dates';
import { OFFLINE_DIARY_VERSION, type OfflineDiarySnapshot } from '@/lib/offline-diary/snapshot';
import { useOfflineDiarySaver } from '@/lib/offline-diary/useOfflineDiarySaver';
import { setQueryAuthScope, queryKeys } from '@/lib/queries/keys';
import { siteQueryKeyHash } from '@/lib/queries/queryClient';
import { useNetInfo } from '@react-native-community/netinfo';

const TODAY = calendarDateInTimeZone(new Date(), 'Europe/London');
const TOMORROW = addDaysToDateStr(TODAY, 1);

function snapshot(): OfflineDiarySnapshot {
  const booking = (id: string, guestName: string, startTime: string, phone: string | null = null) => ({
    id,
    startTime,
    endTime: '',
    guestName,
    serviceName: 'Cut and finish',
    status: 'Booked',
    arrived: false,
    personLabel: null,
    phone,
  });
  return {
    v: OFFLINE_DIARY_VERSION,
    userId: 'user-1',
    siteKey: 'home',
    venueName: 'Aura Studio',
    timeZone: 'Europe/London',
    savedAt: new Date().toISOString(),
    days: [
      {
        date: TODAY,
        calendars: [
          {
            id: 'c1',
            name: 'Jenny',
            workingHours: [{ start: '09:00', end: '17:00' }],
            bookings: [booking('b1', 'Imogen Whitlock', '10:00', '07700 900123')],
            blocks: [{ startTime: '12:00', endTime: '13:00', reason: 'Lunch' }],
          },
        ],
      },
      {
        date: TOMORROW,
        calendars: [
          { id: 'c1', name: 'Jenny', workingHours: [], bookings: [booking('b9', 'Tomorrow Client', '09:00')], blocks: [] },
        ],
      },
    ],
  };
}

function withClient(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { queryKeyHashFn: siteQueryKeyHash, retry: false, gcTime: Infinity } } });
}

beforeEach(() => {
  mockOffline = true;
  mockLoad.mockReset();
  mockSave.mockClear();
  (useNetInfo as jest.Mock).mockReturnValue({ isConnected: false });
});

describe('OfflineDiaryView', () => {
  it('shows the saved day with the offline banner and the time it was saved', async () => {
    mockLoad.mockResolvedValue(snapshot());
    await render(<OfflineDiaryView />);
    const banner = await screen.findByText(/^You're offline\. Showing your diary as it was at \d\d:\d\d\. Changes are paused until you reconnect\.$/);
    expect(banner).toBeTruthy();
    expect(screen.getByText('Imogen Whitlock')).toBeTruthy();
    expect(screen.getByText('Blocked: Lunch')).toBeTruthy();
    expect(screen.getByText('Working 09:00 to 17:00')).toBeTruthy();
    expect(mockLoad).toHaveBeenCalledWith('user-1', 'home');
  });

  it('is read only: nothing to press but the day switch and a phone number', async () => {
    mockLoad.mockResolvedValue(snapshot());
    await render(<OfflineDiaryView />);
    await screen.findByText('Imogen Whitlock');
    for (const label of [/new booking/i, /walk-in/i, /check out/i, /cancel/i, /no-show/i, /arrived/i, /block time/i]) {
      expect(screen.queryByRole('button', { name: label })).toBeNull();
    }
    expect(screen.getByRole('link', { name: 'Call 07700 900123' })).toBeTruthy();
  });

  it('switches between today and tomorrow', async () => {
    mockLoad.mockResolvedValue(snapshot());
    await render(<OfflineDiaryView />);
    await screen.findByText('Imogen Whitlock');
    await fireEvent.press(screen.getByText('Tomorrow'));
    expect(screen.getByText('Tomorrow Client')).toBeTruthy();
    expect(screen.queryByText('Imogen Whitlock')).toBeNull();
  });

  it('says so plainly when nothing is saved on this phone', async () => {
    mockLoad.mockResolvedValue(null);
    await render(<OfflineDiaryView />);
    expect(await screen.findByText('Your diary is not saved on this phone yet')).toBeTruthy();
  });

  it('on a build that cannot save the diary, never promises to', async () => {
    mockSupported = false;
    try {
      mockLoad.mockResolvedValue(null);
      await render(<OfflineDiaryView />);
      expect(await screen.findByText('Your diary will show again when you reconnect.')).toBeTruthy();
      expect(screen.queryByText('Your diary is not saved on this phone yet')).toBeNull();
    } finally {
      mockSupported = true;
    }
  });

  it('takes the place of the app-wide offline banner, so the offline line is said once', async () => {
    mockLoad.mockResolvedValue(snapshot());
    await render(
      <>
        <OfflineBanner />
        <OfflineDiaryView />
      </>,
    );
    await screen.findByText('Imogen Whitlock');
    expect(screen.queryByText("You're offline. Changes won't save until you reconnect.")).toBeNull();
    expect(screen.getAllByText(/You're offline/)).toHaveLength(1);
  });

  it('gives the app-wide offline banner back while another tab is in front, and takes it again after', async () => {
    const appWide = "You're offline. Changes won't save until you reconnect.";
    const tree = () => (
      <>
        <OfflineBanner />
        <OfflineDiaryView />
      </>
    );
    mockLoad.mockResolvedValue(snapshot());
    try {
      const { rerender } = await render(tree());
      await screen.findByText('Imogen Whitlock');
      expect(screen.queryByText(appWide)).toBeNull();
      mockFocused = false;
      await rerender(tree());
      expect(screen.getByText(appWide)).toBeTruthy();
      mockFocused = true;
      await rerender(tree());
      expect(screen.queryByText(appWide)).toBeNull();
    } finally {
      mockFocused = true;
    }
  });
});

describe('CalendarOfflineGate', () => {
  const Live = () => <Text>Live diary</Text>;

  it('online: the live diary, as before', async () => {
    mockOffline = false;
    await render(<CalendarOfflineGate live={Live} />, { wrapper: withClient(newClient()) });
    expect(screen.getByText('Live diary')).toBeTruthy();
  });

  it('offline with nothing loaded (a cold start): the saved diary, and no live diary to write to', async () => {
    mockLoad.mockResolvedValue(snapshot());
    await render(<CalendarOfflineGate live={Live} />, { wrapper: withClient(newClient()) });
    expect(await screen.findByText('Imogen Whitlock')).toBeTruthy();
    expect(screen.queryByText('Live diary')).toBeNull();
  });

  it('offline with the diary already loaded this session: keeps the live diary', async () => {
    const client = newClient();
    client.setQueryData(queryKeys.practitioners.list('token', null, false, true), { practitioners: [] });
    client.setQueryData(queryKeys.calendar.grid('token', 'c1', TODAY, TODAY), { calendars: [] });
    await render(<CalendarOfflineGate live={Live} />, { wrapper: withClient(client) });
    expect(screen.getByText('Live diary')).toBeTruthy();
  });
});

describe('useOfflineDiarySaver', () => {
  beforeEach(() => setQueryAuthScope('user-1'));
  afterEach(() => {
    setQueryAuthScope(null);
    jest.useRealTimers();
  });

  /** Let the save debounce (800 ms) run out on fake timers, rather than waiting for it. */
  const pastTheDebounce = () =>
    act(async () => {
      jest.advanceTimersByTime(1200);
    });

  const input = {
    enabled: true,
    userId: 'user-1',
    siteKey: 'home',
    venueName: 'Aura Studio',
    timeZone: 'Europe/London',
    accessToken: 'token',
    calendarIds: ['c1', 'c2'],
  };

  const gridFor = (date: string) => ({
    calendars: [
      {
        calendarId: 'c1',
        calendarName: 'Jenny',
        dates: [
          {
            date,
            workingHours: [],
            bookings: [
              { id: 'b1', guestName: 'Imogen', serviceName: 'Cut', startTime: '10:00', endTime: '11:00', status: 'Booked', payment_state: 'paid' },
            ],
            blocks: [],
            sessions: [],
          },
        ],
      },
    ],
  });

  it('on a build that cannot save, fetches nothing for the copy and saves nothing', async () => {
    mockSupported = false;
    try {
      const { apiFetch } = jest.requireMock('@/lib/api/client') as { apiFetch: jest.Mock };
      apiFetch.mockClear();
      jest.useFakeTimers();
      const client = newClient();
      await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
      await act(async () => {
        client.setQueryData(queryKeys.calendar.grid('token', 'c1,c2', TODAY, TODAY), gridFor(TODAY));
      });
      await pastTheDebounce();
      expect(apiFetch).not.toHaveBeenCalled();
      expect(mockSave).not.toHaveBeenCalled();
    } finally {
      mockSupported = true;
    }
  });

  it('saves today when the diary loads it, with a phone from a booking detail already loaded', async () => {
    const client = newClient();
    client.setQueryData(queryKeys.bookings.detail('token', 'b1'), { guest: { phone: '07700 900123' } });
    await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
    await act(async () => {
      client.setQueryData(queryKeys.calendar.grid('token', 'c1,c2', TODAY, TODAY), gridFor(TODAY));
    });
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const saved = (mockSave.mock.calls[0] as unknown[])[0] as OfflineDiarySnapshot;
    expect(saved.userId).toBe('user-1');
    expect(saved.siteKey).toBe('home');
    expect(saved.days.map((d) => d.date)).toEqual([TODAY]);
    expect(saved.days[0].calendars[0].bookings[0]).toMatchObject({ guestName: 'Imogen', phone: '07700 900123' });
    expect(JSON.stringify(saved)).not.toContain('paid');
  });

  it('keeps no phone for a viewer from whom contact details are hidden', async () => {
    const client = newClient();
    client.setQueryData(queryKeys.bookings.detail('token', 'b1'), {
      contacts_hidden: true,
      guest: { phone: '07700 900123' },
    });
    await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
    await act(async () => {
      client.setQueryData(queryKeys.calendar.grid('token', 'c1,c2', TODAY, TODAY), gridFor(TODAY));
    });
    await waitFor(() => expect(mockSave).toHaveBeenCalled(), { timeout: 3000 });
    const saved = (mockSave.mock.calls[0] as unknown[])[0] as OfflineDiarySnapshot;
    expect(saved.days[0].calendars[0].bookings[0].phone).toBeNull();
  });

  it('ignores a grid for some calendars only, and days other than today and tomorrow', async () => {
    jest.useFakeTimers();
    const client = newClient();
    await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
    await act(async () => {
      client.setQueryData(queryKeys.calendar.grid('token', 'c1', TODAY, TODAY), gridFor(TODAY));
      client.setQueryData(
        queryKeys.calendar.grid('token', 'c1,c2', '2020-01-01', '2020-01-01'),
        gridFor('2020-01-01'),
      );
    });
    await pastTheDebounce();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('saves once the 800 ms debounce has run out, and not before', async () => {
    jest.useFakeTimers();
    const client = newClient();
    await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
    await act(async () => {
      client.setQueryData(queryKeys.calendar.grid('token', 'c1,c2', TODAY, TODAY), gridFor(TODAY));
    });
    expect(mockSave).not.toHaveBeenCalled();
    await pastTheDebounce();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('saves nothing once the person has signed out', async () => {
    jest.useFakeTimers();
    const client = newClient();
    await renderHook(() => useOfflineDiarySaver(input), { wrapper: withClient(client) });
    await act(async () => {
      client.setQueryData(queryKeys.calendar.grid('token', 'c1,c2', TODAY, TODAY), gridFor(TODAY));
      setQueryAuthScope(null);
    });
    await pastTheDebounce();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
