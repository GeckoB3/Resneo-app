/** What a signed-in person sees while the app cannot reach the server (AP-2). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

let mockOffline = false;
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/lib/network/useIsOffline', () => ({ useIsOffline: () => mockOffline }));
const mockAuth = { user: { id: 'user-1' }, waitingForConnection: false, retryConnection: jest.fn(async () => undefined) };
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => mockAuth }));
const mockLoad = jest.fn(async () => null as unknown);
jest.mock('@/lib/offline-diary/store', () => ({
  loadOfflineDiary: () => mockLoad(),
  offlineDiarySiteKey: () => 'home',
  isOfflineDiarySupported: () => true,
}));

import { addDaysToDateStr, calendarDateInTimeZone } from '@/lib/dates/venue-dates';
import { recordServerReach, resetServerReachForTests } from '@/lib/network/server-reach';
import ModeLoadingScreen from './mode-loading';

const today = calendarDateInTimeZone(new Date(), 'Europe/London');
const diary = {
  v: 1, userId: 'user-1', siteKey: 'home', venueName: 'Aura', timeZone: 'Europe/London', savedAt: new Date().toISOString(),
  days: [today, addDaysToDateStr(today, 1)].map((date) => ({
    date,
    calendars: [{ id: 'c', name: 'Ella', workingHours: [], blocks: [], bookings: [
      { id: 'b', startTime: '10:00', endTime: '11:00', guestName: 'Dana Test', serviceName: 'Cut', status: 'Booked', arrived: false, personLabel: null, phone: null },
    ] }],
  })),
};

beforeEach(() => {
  mockOffline = false;
  mockAuth.waitingForConnection = false;
  mockAuth.retryConnection.mockClear();
  mockLoad.mockReset().mockResolvedValue(null);
  resetServerReachForTests();
});
afterEach(() => jest.useRealTimers());

it('waits as before when there is a connection', async () => {
  await render(<ModeLoadingScreen />);
  expect(screen.getByText('Loading your account…')).toBeTruthy();
});

it('shows the saved diary when the login could not be renewed, Wi-Fi or not', async () => {
  mockAuth.waitingForConnection = true;
  mockLoad.mockResolvedValue(diary);
  await render(<ModeLoadingScreen />);
  expect(await screen.findByText('Dana Test')).toBeTruthy();
});

it('with no saved diary, says there is no connection and tries again when asked', async () => {
  mockAuth.waitingForConnection = true;
  await render(<ModeLoadingScreen />);
  expect(await screen.findByText('No connection')).toBeTruthy();
  let finish: () => void = () => undefined;
  mockAuth.retryConnection.mockImplementation(() => new Promise<undefined>((r) => (finish = () => r(undefined))));
  await fireEvent.press(screen.getByText('Try again'));
  expect(mockAuth.retryConnection).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Loading your account…')).toBeTruthy();
  await act(async () => finish());
  expect(screen.getByText('No connection')).toBeTruthy();
});

it('shows the saved diary at once when the server did not answer, and goes on waiting with none', async () => {
  recordServerReach(false);
  mockLoad.mockResolvedValue(diary);
  const first = await render(<ModeLoadingScreen />);
  expect(await screen.findByText('Dana Test')).toBeTruthy();
  await first.unmount();
  mockLoad.mockResolvedValue(null);
  await render(<ModeLoadingScreen />);
  expect(screen.getByText('Loading your account…')).toBeTruthy();
});

it('fills a long wait with the saved diary', async () => {
  jest.useFakeTimers();
  mockLoad.mockResolvedValue(diary);
  await render(<ModeLoadingScreen />);
  await act(async () => void (await jest.advanceTimersByTimeAsync(5_000)));
  expect(screen.queryByText('Dana Test')).toBeNull();
  await act(async () => void (await jest.advanceTimersByTimeAsync(1_500)));
  expect(screen.getByText('Dana Test')).toBeTruthy();
});
