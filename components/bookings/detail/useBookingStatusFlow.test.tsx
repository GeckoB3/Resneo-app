/**
 * The requests the undo flow sends (DD-3), end to end through the real mutation:
 *  - Cancel: PATCH /api/venue/bookings/{id} with `defer_cancellation_guest_notification: true`.
 *  - A held message: POST /api/venue/bookings/{id}/cancellation-notify after 60 seconds, on Send
 *    now, or when the host lets go of the booking; a 404 (older web) reads as sent.
 *  - Undo: PATCH { status: 'Booked' } (Reinstate, Undo No-Show) or { status: 'Seated' } (Reopen),
 *    and no notify.
 *  - An older server (no `cancellation_notification_deferred`): Undo for 10 seconds, never a notify.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/api/client', () => {
  const actual = jest.requireActual('@/lib/api/client');
  return { ...actual, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/components/bookings/AcceptUnpaidSheet', () => ({
  useAcceptUnpaidGuard: () => ({ intercept: () => false, sheet: null }),
}));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: { bookingStatusUndone: 'booking_status_undone' }, track: jest.fn() }));

import { useBookingStatusFlow } from '@/components/bookings/detail/useBookingStatusFlow';
import { ApiError } from '@/lib/api/client';

function row(status: string, extra: Record<string, unknown> = {}) {
  return { id: 'b1', status, booking_date: '2026-12-03', booking_time: '10:00:00', party_size: 1, ...extra };
}

function setup(bookingId: string | null = 'b1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(({ id }: { id: string | null }) => useBookingStatusFlow(id), {
    wrapper,
    initialProps: { id: bookingId },
  });
}

/** Every request as "METHOD path body". */
function requests(): string[] {
  return mockApiFetch.mock.calls.map(([path, init]: [string, { method?: string; body?: string }]) =>
    `${init?.method ?? 'GET'} ${path} ${init?.body ?? ''}`.trim(),
  );
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockApiFetch.mockReset();
  mockToast.success.mockClear();
  mockToast.error.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('useBookingStatusFlow: Cancel with a held message', () => {
  beforeEach(() => {
    mockApiFetch.mockImplementation((path: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'PATCH') {
        const body = JSON.parse(init.body ?? '{}') as { status: string };
        return Promise.resolve(row(body.status, body.status === 'Cancelled' ? { cancellation_notification_deferred: true } : {}));
      }
      if (path.endsWith('/cancellation-notify')) return Promise.resolve(null);
      return Promise.resolve(null);
    });
  });

  it('asks the server to hold the message, then sends it after 60 seconds', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    expect(requests()[0]).toBe(
      'PATCH /api/venue/bookings/b1 {"status":"Cancelled","defer_cancellation_guest_notification":true}',
    );
    expect(result.current.pendingUndo).toMatchObject({ kind: 'cancel', notifyDeferred: true });
    await act(async () => {
      jest.advanceTimersByTime(59_000);
    });
    expect(requests().some((r) => r.includes('cancellation-notify'))).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    await flush();
    expect(requests()).toContain('POST /api/venue/bookings/b1/cancellation-notify {}');
    expect(result.current.pendingUndo).toBeNull();
  });

  it('sends it at once on Send now', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    await act(async () => {
      result.current.sendNow();
    });
    await flush();
    expect(requests().filter((r) => r.includes('cancellation-notify'))).toHaveLength(1);
    expect(mockToast.success).toHaveBeenCalledWith('Cancellation message sent to the client.');
  });

  it('reinstates on Undo and never sends the message', async () => {
    const { result, unmount } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    await act(async () => {
      result.current.undo();
    });
    await flush();
    expect(requests()[1]).toBe('PATCH /api/venue/bookings/b1 {"status":"Booked"}');
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    await act(async () => {
      await unmount();
    });
    await flush();
    expect(requests().some((r) => r.includes('cancellation-notify'))).toBe(false);
    expect(mockToast.success).toHaveBeenCalledWith('Appointment reinstated.');
  });

  it("shows the server's sentence and sends the message when the reinstate is refused", async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    mockApiFetch.mockImplementationOnce(() =>
      Promise.reject(new ApiError('That time has been booked since, so the booking cannot be reinstated.', 409)),
    );
    await act(async () => {
      result.current.undo();
    });
    await flush();
    expect(mockToast.error).toHaveBeenCalledWith('That time has been booked since, so the booking cannot be reinstated.');
    expect(requests()).toContain('POST /api/venue/bookings/b1/cancellation-notify {}');
  });

  it('sends the held message when the screen is left, never drops it', async () => {
    const { result, unmount } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    await act(async () => {
      await unmount();
    });
    await flush();
    expect(requests()).toContain('POST /api/venue/bookings/b1/cancellation-notify {}');
  });

  it('sends the held message when another booking opens in the same sheet', async () => {
    const { result, rerender } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    await act(async () => {
      await rerender({ id: null });
    });
    await flush();
    expect(requests()).toContain('POST /api/venue/bookings/b1/cancellation-notify {}');
  });

  it('treats a 404 from an older web as already sent', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    mockApiFetch.mockImplementationOnce(() => Promise.reject(new ApiError('Not found', 404)));
    await act(async () => {
      result.current.sendNow();
    });
    await flush();
    expect(mockToast.error).not.toHaveBeenCalled();
  });
});

describe('useBookingStatusFlow: an older server, No-show and Complete', () => {
  beforeEach(() => {
    mockApiFetch.mockImplementation((_path: string, init?: { method?: string; body?: string }) => {
      const body = JSON.parse(init?.body ?? '{}') as { status: string };
      return Promise.resolve(row(body.status));
    });
  });

  it('offers Undo for 10 seconds and sends nothing when the server sent the message already', async () => {
    const { result, unmount } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Cancelled');
    });
    await flush();
    expect(result.current.pendingUndo).toMatchObject({ kind: 'cancel', notifyDeferred: false });
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(result.current.pendingUndo).toBeNull();
    await act(async () => {
      await unmount();
    });
    await flush();
    expect(requests().some((r) => r.includes('cancellation-notify'))).toBe(false);
  });

  it('undoes a no-show back to Booked', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('No-Show');
    });
    await flush();
    expect(requests()[0]).toBe('PATCH /api/venue/bookings/b1 {"status":"No-Show"}');
    expect(result.current.pendingUndo).toMatchObject({ kind: 'no_show' });
    await act(async () => {
      result.current.undo();
    });
    await flush();
    expect(requests()[1]).toBe('PATCH /api/venue/bookings/b1 {"status":"Booked"}');
  });

  it('undoes a completion back to started', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Completed');
    });
    await flush();
    expect(result.current.pendingUndo).toMatchObject({ kind: 'complete' });
    await act(async () => {
      result.current.undo();
    });
    await flush();
    expect(requests()[1]).toBe('PATCH /api/venue/bookings/b1 {"status":"Seated"}');
  });

  it('offers no undo for Start', async () => {
    const { result } = await setup();
    await act(async () => {
      result.current.handleStatusChange('Seated');
    });
    await flush();
    expect(result.current.pendingUndo).toBeNull();
  });
});

describe('useBookingStatusFlow: Arrived (AD-9)', () => {
  beforeEach(() => {
    mockApiFetch.mockImplementation((_path: string, init?: { body?: string }) =>
      Promise.resolve(row((JSON.parse(init?.body ?? '{}') as { status?: string }).status ?? 'Booked')),
    );
  });

  it('offers Undo, which clears the arrival and touches no status', async () => {
    const { result } = await setup();
    await act(async () => result.current.handleArrived());
    expect(result.current.pendingUndo?.kind).toBe('arrived');
    await act(async () => result.current.undo());
    await flush();
    expect(requests()).toEqual(['PATCH /api/venue/bookings/b1 {"client_arrived":false}']);
    expect(result.current.pendingUndo).toBeNull();
  });

  it('withdraws the offer once the visit is started', async () => {
    const { result } = await setup();
    await act(async () => result.current.handleArrived());
    await act(async () => result.current.handleStatusChange('Seated'));
    await flush();
    expect(result.current.pendingUndo).toBeNull();
  });
});
