/**
 * Wi-Fi with no internet (23 Dec 2026): the phone says it is connected, nothing answers. The saved
 * diary stands in on the Calendar tab, and the staff check does not send the app round in circles.
 * Uses the app's real request function and query client; only `fetch` is stood in for.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

const mockLoad = jest.fn(async () => null as unknown);
let mockSupported = true;
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/lib/offline-diary/store', () => ({
  loadOfflineDiary: () => mockLoad(),
  saveOfflineDiary: jest.fn(async () => true),
  offlineDiarySiteKey: () => 'home',
  isOfflineDiarySupported: () => mockSupported,
}));
jest.mock('@/lib/network/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true, getApiUrl: () => 'https://api.test' }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: null }) }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token', currentAccessToken: () => 'token' }));

import { CalendarOfflineGate, STAND_IN_RETRY_MS } from '@/components/calendar/offline/CalendarOfflineGate';
import { addDaysToDateStr, calendarDateInTimeZone } from '@/lib/dates/venue-dates';
import { getServerReach, resetServerReachForTests } from '@/lib/network/server-reach';
import { queryClient } from '@/lib/queries/queryClient';
import { usePractitioners } from '@/lib/queries/usePractitioners';
import { clearLatchedRole, useRole } from '@/lib/queries/useRole';

let net: 'down' | 'up' | 'fault' = 'down';
const fetchStub = jest.fn(async (_url: string) => {
  if (net === 'down') throw new TypeError('Network request failed');
  const body = net === 'fault' ? { error: 'Oops' } : { practitioners: [] };
  return { ok: net === 'up', status: net === 'up' ? 200 : 500, text: async () => JSON.stringify(body) } as Response;
});

const today = calendarDateInTimeZone(new Date(), 'Europe/London');
const saved = {
  v: 1, userId: 'user-1', siteKey: 'home', venueName: 'Aura', timeZone: 'Europe/London', savedAt: new Date().toISOString(),
  days: [today, addDaysToDateStr(today, 1)].map((date) => ({
    date,
    calendars: [{ id: 'c', name: 'Ella', workingHours: [], blocks: [], bookings: [
      { id: 'b', startTime: '10:00', endTime: '11:00', guestName: 'Dana Test', serviceName: 'Cut', status: 'Booked', arrived: false, personLabel: null, phone: null },
    ] }],
  })),
};

function Live() {
  usePractitioners({ includeInactive: true });
  return <Text>Live diary</Text>;
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const realFetch = globalThis.fetch;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  globalThis.fetch = fetchStub as unknown as typeof fetch;
  net = 'down';
  mockSupported = true;
  mockLoad.mockResolvedValue(saved);
  fetchStub.mockClear();
  queryClient.clear();
  resetServerReachForTests();
  clearLatchedRole();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the Calendar tab', () => {
  it('shows the saved diary, keeps asking, and goes live at the first answer', async () => {
    await render(<CalendarOfflineGate live={Live} />, { wrapper });
    expect(screen.getByText('Live diary')).toBeTruthy();
    await pass(3_000);
    expect(screen.getByText('Dana Test')).toBeTruthy();
    expect(screen.queryByText('Live diary')).toBeNull();

    fetchStub.mockClear();
    await pass(3 * STAND_IN_RETRY_MS);
    expect(fetchStub).toHaveBeenCalled();
    expect(screen.getByText('Dana Test')).toBeTruthy();

    net = 'up';
    await pass(STAND_IN_RETRY_MS + 100);
    expect(getServerReach()).toBe(true);
    expect(screen.getByText('Live diary')).toBeTruthy();
    fetchStub.mockClear();
    await pass(5 * STAND_IN_RETRY_MS);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('a fault on our side is an answer: the live diary stays and says so', async () => {
    net = 'fault';
    await render(<CalendarOfflineGate live={Live} />, { wrapper });
    await pass(5_000);
    expect(screen.getByText('Live diary')).toBeTruthy();
    expect(screen.queryByText('Dana Test')).toBeNull();
  });

  it('with nothing saved, or a build that cannot save, the live diary stays', async () => {
    mockLoad.mockResolvedValue(null);
    const first = await render(<CalendarOfflineGate live={Live} />, { wrapper });
    await pass(5_000);
    expect(screen.getByText('Live diary')).toBeTruthy();
    await first.unmount();

    mockLoad.mockResolvedValue(saved);
    mockSupported = false;
    await render(<CalendarOfflineGate live={Live} />, { wrapper });
    await pass(5_000);
    expect(screen.getByText('Live diary')).toBeTruthy();
  });
});

describe('the staff check', () => {
  it('stays "could not find out" while it is asked again, so the staff side is not taken away', async () => {
    const seen: string[] = [];
    const root = await renderHook(() => { const role = useRole(); seen.push(role); return role; }, { wrapper });
    await pass(3_000);
    expect(root.result.current).toBe('unknown');
    // The staff side mounts, and its own staff check asks again.
    seen.length = 0;
    await renderHook(() => useRole(), { wrapper });
    await pass(3_000);
    expect(new Set(seen.length ? seen : [root.result.current])).toEqual(new Set(['unknown']));
  });
});
