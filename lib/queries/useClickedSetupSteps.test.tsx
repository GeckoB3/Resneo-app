/**
 * Suggestion taps kept on the server (web FR-15): the server's list is read, a tap is POSTed,
 * keys stored on this device are sent up once and then removed, and an older web (no list, POST
 * 404) falls back to the device store with no error.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));

let mockPostOk = true;
const mockApiFetch = jest.fn(async (_path: string, _init: unknown) => {
  if (!mockPostOk) {
    const { ApiError } = jest.requireActual<typeof import('@/lib/api/client')>('@/lib/api/client');
    throw new ApiError('Not found', 404);
  }
  return { ok: true };
});
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, init: unknown) => mockApiFetch(path, init),
}));

import {
  __resetClickedSetupStepsForTests,
  useSetupChecklistClicks,
} from '@/lib/queries/useClickedSetupSteps';

const KEY = 'resneo_setup_checklist_clicked_venue-1';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function posted(): string[] {
  return mockApiFetch.mock.calls.map(
    ([, init]) => (JSON.parse((init as { body: string }).body) as { step_key: string }).step_key,
  );
}

beforeEach(() => {
  __resetClickedSetupStepsForTests();
  mockStore.clear();
  mockApiFetch.mockClear();
  mockPostOk = true;
});

it("reads the server's list and POSTs a new tap", async () => {
  const { result } = await renderHook(
    () => useSetupChecklistClicks({ setup_checklist_clicked_keys: ['review_comms'] }, 'venue-1'),
    { wrapper },
  );
  expect(result.current.clicked.has('review_comms')).toBe(true);
  await act(async () => {
    result.current.markClicked('import_bookings_customers');
  });
  expect(result.current.clicked.has('import_bookings_customers')).toBe(true);
  expect(mockApiFetch).toHaveBeenCalledWith(
    '/api/venue/setup-checklist-clicked',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(posted()).toEqual(['import_bookings_customers']);
});

it('sends the keys stored on this device up once, then removes them', async () => {
  mockStore.set(KEY, JSON.stringify(['review_comms', 'customise_booking_page']));
  const { result } = await renderHook(
    () => useSetupChecklistClicks({ setup_checklist_clicked_keys: ['review_comms'] }, 'venue-1'),
    { wrapper },
  );
  await waitFor(() => expect(mockStore.has(KEY)).toBe(false));
  expect(posted()).toEqual(['customise_booking_page']);
  expect(result.current.clicked.has('customise_booking_page')).toBe(true);
});

it('keeps the device keys when the upload fails, to try again', async () => {
  mockPostOk = false;
  mockStore.set(KEY, JSON.stringify(['customise_booking_page']));
  const serverStatus = { setup_checklist_clicked_keys: [] as string[] };
  await renderHook(() => useSetupChecklistClicks(serverStatus, 'venue-1'), { wrapper });
  await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(1));
  expect(mockStore.has(KEY)).toBe(true);
});

it('an older web (no list): uses the device store and never POSTs', async () => {
  const { result } = await renderHook(() => useSetupChecklistClicks({}, 'venue-1'), { wrapper });
  await act(async () => {
    result.current.markClicked('review_comms');
  });
  expect(result.current.clicked.has('review_comms')).toBe(true);
  expect(mockApiFetch).not.toHaveBeenCalled();
  await waitFor(() => expect(mockStore.get(KEY)).toBe(JSON.stringify(['review_comms'])));
});

it('a 404 on the tap is quiet: the row still ticks for this session', async () => {
  mockPostOk = false;
  const { result } = await renderHook(
    () => useSetupChecklistClicks({ setup_checklist_clicked_keys: [] }, 'venue-1'),
    { wrapper },
  );
  await act(async () => {
    result.current.markClicked('review_comms');
  });
  expect(result.current.clicked.has('review_comms')).toBe(true);
});

it('ignores keys that are not suggestions', async () => {
  const { result } = await renderHook(
    () => useSetupChecklistClicks({ setup_checklist_clicked_keys: [] }, 'venue-1'),
    { wrapper },
  );
  await act(async () => {
    result.current.markClicked('stripe_connected');
  });
  expect(mockApiFetch).not.toHaveBeenCalled();
});
