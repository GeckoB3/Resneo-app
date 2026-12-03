/**
 * Close the day on Today (web UX review DD-13, DD-14, Phase 1): hidden while the day runs, when
 * nothing waits, and on a web deploy older than the route (404); once the day is over, each
 * unsettled visit with its time, client, services and staff, and what is owed; three outcomes of
 * equal weight in a fixed order with nothing pre-selected (owner decision 7); Mark complete sends
 * Start then Complete; No-show asks "Tap to confirm" first, as the booking sheet does; a failure
 * keeps the row with a plain sentence; earlier visits carry their date; open sales offer Finish
 * and, where the login may, Void.
 *
 * The route is mocked at `apiFetch` with a real QueryClient, so the hook's own handling is what
 * the tests see. jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { ApiError } from '@/lib/api/client';
import type { CloseDayVisit, CloseTheDayResponse } from '@/lib/close-the-day/close-the-day';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/lib/haptics', () => ({
  hapticSelect: jest.fn(),
  hapticSuccess: jest.fn(),
  hapticTap: jest.fn(),
  hapticWarning: jest.fn(),
  hapticError: jest.fn(),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useFocusEffect: jest.fn() }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { timezone: 'Europe/London' } }) }));

const mockToast = { show: jest.fn(), success: jest.fn(), error: jest.fn(), info: jest.fn(), dismiss: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 400, height: 800, scale: 2, fontScale: mockFontScale }),
}));
let mockOffline = false;
jest.mock('@/lib/network/useIsOffline', () => ({ useIsOffline: () => mockOffline }));
const mockOpenCheckout = jest.fn();
jest.mock('@/components/pos/useOpenCheckout', () => ({
  saleHref: (id: string) => `/checkout/${id}`,
  useOpenCheckout: () => ({ open: mockOpenCheckout, openingKey: null }),
}));
let mockCanVoid = false;
jest.mock('@/lib/queries/usePos', () => ({
  usePosEnabled: () => true,
  usePosBootstrap: () => ({ data: { capabilities: { void_open_sale: mockCanVoid } } }),
}));
const mockVoidMounted = jest.fn();
jest.mock('@/components/today/CloseTheDayVoidSale', () => ({
  CloseTheDayVoidSale: ({ saleId }: { saleId: string }) => {
    mockVoidMounted(saleId);
    return null;
  },
}));

type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockHandler: (call: Call) => unknown = () => ({});
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, options: { method?: string; body?: string } = {}) => {
    const call = { path, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : undefined };
    mockCalls.push(call);
    try {
      return Promise.resolve(mockHandler(call));
    } catch (e) {
      return Promise.reject(e);
    }
  },
}));

import { CloseTheDayCard } from './CloseTheDayCard';

function visit(n: number, partial: Partial<CloseDayVisit> = {}): CloseDayVisit {
  return {
    booking_id: `b${n}`,
    group_booking_id: null,
    booking_ids: [`b${n}`],
    date: '2026-12-02',
    start_time: `1${n}:00`,
    end_time: `1${n}:45`,
    client_name: `Client ${n}`,
    services: ['Cut', 'Blow dry'],
    staff: ['Cara'],
    status: 'Booked',
    arrived: false,
    owed_pence: 4500,
    currency: 'GBP',
    checkout_available: true,
    ...partial,
  };
}

function day(partial: Partial<CloseTheDayResponse> = {}): CloseTheDayResponse {
  return {
    date: '2026-12-02',
    now_local: '21:40',
    last_end_time: '18:00',
    day_over: true,
    visits: [],
    earlier_visits: [],
    stale_open_sales: [],
    ...partial,
  };
}

let listAnswer: unknown = day();
let writeAnswer: (call: Call) => unknown = () => ({});

let client: QueryClient;
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function renderCard() {
  await render(
    <Wrapper>
      <CloseTheDayCard />
    </Wrapper>,
  );
}

const gets = () => mockCalls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/venue/close-the-day'));
const patches = () => mockCalls.filter((c) => c.method === 'PATCH');

beforeEach(() => {
  mockCalls.length = 0;
  mockPush.mockReset();
  mockOpenCheckout.mockReset();
  mockVoidMounted.mockReset();
  Object.values(mockToast).forEach((fn) => fn.mockReset());
  mockCanVoid = false;
  mockOffline = false;
  mockFontScale = 1;
  listAnswer = day();
  writeAnswer = () => ({});
  mockHandler = (call) => {
    const answer = call.method === 'GET' ? listAnswer : writeAnswer(call);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
});
afterEach(() => client.clear());

describe('CloseTheDayCard: when it shows', () => {
  it('is hidden when nothing waits', async () => {
    await renderCard();
    await waitFor(() => expect(gets()).toHaveLength(1));
    expect(screen.queryByTestId('close-the-day-card')).toBeNull();
  });

  it("is hidden while the day's last appointment has not ended", async () => {
    listAnswer = day({ day_over: false, visits: [visit(1)] });
    await renderCard();
    await waitFor(() => expect(gets()).toHaveLength(1));
    expect(screen.queryByTestId('close-the-day-card')).toBeNull();
  });

  it('is hidden, quietly, on a web deploy older than the route (404)', async () => {
    listAnswer = new ApiError('Not found', 404, null);
    await renderCard();
    await waitFor(() => expect(gets()).toHaveLength(1));
    expect(screen.queryByTestId('close-the-day-card')).toBeNull();
    expect(mockToast.error).not.toHaveBeenCalled();
  });
});

describe('CloseTheDayCard: rows', () => {
  it('lists each visit with its time, client, services and staff, and what is owed', async () => {
    listAnswer = day({ visits: [visit(1), visit(2, { owed_pence: null, checkout_available: false })] });
    await renderCard();
    expect(await screen.findByText('Close the day')).toBeTruthy();
    expect(
      screen.getByText('These appointments have finished but are not settled yet. Choose what happened for each one.'),
    ).toBeTruthy();
    expect(screen.getByText('11:00–11:45')).toBeTruthy();
    expect(screen.getByText('Client 1')).toBeTruthy();
    expect(screen.getAllByText('Cut, Blow dry · Cara')).toHaveLength(2);
    expect(screen.getByText('£45.00 to pay')).toBeTruthy();
    // Check out only where checkout is available; the other two outcomes on every row.
    expect(screen.getAllByText('Check out')).toHaveLength(1);
    expect(screen.getAllByText('Mark complete')).toHaveLength(2);
    expect(screen.getAllByText('No-show')).toHaveLength(2);
  });

  it('gives the three outcomes equal weight, in a fixed order, with none pre-selected or highlighted', async () => {
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    const buttons = [
      screen.getByRole('button', { name: 'Check out, Client 1, 11:00–11:45' }),
      screen.getByRole('button', { name: 'Mark complete, Client 1, 11:00–11:45' }),
      screen.getByRole('button', { name: 'No-show, Client 1, 11:00–11:45' }),
    ];
    const looks = buttons.map((b) => {
      const s = StyleSheet.flatten(b.props.style) as Record<string, unknown>;
      return { bg: s.backgroundColor, border: s.borderColor, grow: s.flexGrow, basis: s.flexBasis, minHeight: s.minHeight };
    });
    for (const look of looks) expect(look).toEqual(looks[0]);
    expect(looks[0].minHeight).toBeGreaterThanOrEqual(44);
    for (const b of buttons) {
      expect(b.props.accessibilityState?.selected).toBeFalsy();
      expect(b.props.accessibilityState?.disabled).toBe(false);
    }
    // In order: Check out, Mark complete, No-show.
    const labels = screen
      .getAllByText(/^(Check out|Mark complete|No-show)$/)
      .map((n) => n.props.children as string);
    expect(labels).toEqual(['Check out', 'Mark complete', 'No-show']);
    // Nothing is sent until staff choose.
    expect(patches()).toEqual([]);
  });

  it('turns Check out off while the phone is offline, and leaves the other two (phone test, 3 Dec 2026)', async () => {
    mockOffline = true;
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    const checkout = screen.getByRole('button', { name: 'Check out, Client 1, 11:00–11:45' });
    expect(checkout.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByRole('button', { name: 'Mark complete, Client 1, 11:00–11:45' }).props.accessibilityState?.disabled).toBeFalsy();
  });

  it('stacks the three outcomes, in the same order, at large text sizes (phone test at 200%, 3 Dec 2026)', async () => {
    listAnswer = day({ visits: [visit(1)] });
    mockFontScale = 2;
    await renderCard();
    await screen.findByText('Client 1');
    const checkout = screen.getByRole('button', { name: 'Check out, Client 1, 11:00–11:45' });
    const look = StyleSheet.flatten(checkout.props.style) as Record<string, unknown>;
    expect(look.width).toBe('100%');
    const labels = screen.getAllByText(/^(Check out|Mark complete|No-show)$/).map((n) => n.props.children);
    expect(labels).toEqual(['Check out', 'Mark complete', 'No-show']);
  });

  it('keeps them side by side at normal text sizes', async () => {
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    const look = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Check out, Client 1, 11:00–11:45' }).props.style,
    ) as Record<string, unknown>;
    expect(look.width).toBeUndefined();
    expect(look.flexBasis).toBe(0);
  });

  it('puts earlier visits under "Earlier this week" with their date', async () => {
    listAnswer = day({ day_over: false, visits: [visit(1)], earlier_visits: [visit(3, { date: '2026-11-30' })] });
    await renderCard();
    expect(await screen.findByText('Earlier this week')).toBeTruthy();
    expect(screen.getByText('Mon 30 Nov, 13:00–13:45')).toBeTruthy();
    // Today's own visits wait for the day to be over.
    expect(screen.queryByText('Client 1')).toBeNull();
  });
});

describe('CloseTheDayCard: outcomes', () => {
  it('Mark complete sends Start, then Complete, then the row leaves with a toast', async () => {
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    // The list read after the change answers without the settled visit.
    writeAnswer = () => {
      listAnswer = day();
      return {};
    };
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Mark complete, Client 1, 11:00–11:45' }));
    });
    await waitFor(() =>
      expect(patches()).toEqual([
        { path: '/api/venue/bookings/b1', method: 'PATCH', body: { status: 'Seated' } },
        { path: '/api/venue/bookings/b1', method: 'PATCH', body: { status: 'Completed' } },
      ]),
    );
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith('Visit marked complete for Client 1.'));
    await waitFor(() => expect(screen.queryByText('Client 1')).toBeNull());
  });

  it('keeps the row with a plain sentence when Mark complete is refused', async () => {
    listAnswer = day({ visits: [visit(1)] });
    writeAnswer = () => new ApiError('Cannot change status from Booked to Seated', 400, null);
    await renderCard();
    await screen.findByText('Client 1');
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Mark complete, Client 1, 11:00–11:45' }));
    });
    expect(await screen.findByText('We could not mark this visit complete. Please try again.')).toBeTruthy();
    expect(screen.getByText('Client 1')).toBeTruthy();
    expect(mockToast.success).not.toHaveBeenCalled();
  });

  it('No-show asks "Tap to confirm" first, then marks the lead service', async () => {
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'No-show, Client 1, 11:00–11:45' }));
    });
    expect(patches()).toEqual([]);
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Tap to confirm: no-show for Client 1' }));
    });
    await waitFor(() =>
      expect(patches()).toEqual([{ path: '/api/venue/bookings/b1', method: 'PATCH', body: { status: 'No-Show' } }]),
    );
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith('No-show recorded for Client 1.'));
  });

  it('Check out opens the checkout for the booking, as the booking sheet does', async () => {
    listAnswer = day({ visits: [visit(1)] });
    await renderCard();
    await screen.findByText('Client 1');
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Check out, Client 1, 11:00–11:45' }));
    });
    expect(mockOpenCheckout).toHaveBeenCalledWith({ bookingId: 'b1' });
    expect(patches()).toEqual([]);
  });
});

describe('CloseTheDayCard: open sales from earlier days', () => {
  const sale = {
    sale_id: 's1',
    sale_number: 27,
    opened_at: '2026-11-30T10:00:00Z',
    client_name: null,
    to_pay_pence: 2500,
    currency: 'GBP' as const,
  };

  it('offers Finish, which opens the sale, and no Void for a login that may not void', async () => {
    listAnswer = day({ day_over: false, stale_open_sales: [sale] });
    await renderCard();
    expect(await screen.findByText('Open sales from earlier days')).toBeTruthy();
    expect(screen.getByText('Sale 27 · Walk-in')).toBeTruthy();
    expect(screen.getByText('Opened Mon 30 Nov · £25.00 to pay')).toBeTruthy();
    expect(screen.queryByText('Void')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Finish Sale 27 · Walk-in' }));
    });
    expect(mockPush).toHaveBeenCalledWith('/checkout/s1');
  });

  it("offers Void where the login may, through Checkout's own void flow", async () => {
    mockCanVoid = true;
    listAnswer = day({ day_over: false, stale_open_sales: [sale] });
    await renderCard();
    await screen.findByText('Sale 27 · Walk-in');
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Void Sale 27 · Walk-in' }));
    });
    expect(mockVoidMounted).toHaveBeenCalledWith('s1');
  });
});
