/**
 * Which failed requests reach Sentry (codebase health review, 5 Dec 2026, item 3.2): server faults
 * and unreadable answers, once per (kind, method, route, status) a session; everything else is a
 * breadcrumb.
 */
import { ApiError } from '@/lib/api/client';
import { addBreadcrumb, captureException } from '@/lib/observability';
import {
  classifyApiFailure,
  markReported,
  reportQueryFailure,
  resetApiFailureReportingForTests,
  routePathWithoutIds,
} from '@/lib/observability/api-failure-reporting';

jest.mock('@/lib/env', () => ({ getApiUrl: () => 'https://api.test', getWebUrl: () => 'https://web.test' }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), addBreadcrumb: jest.fn() }));
// lib/queries/queryClient (the wiring test) listens to NetInfo when loaded.
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()) },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const mockCapture = captureException as jest.MockedFunction<typeof captureException>;
const mockBreadcrumb = addBreadcrumb as jest.MockedFunction<typeof addBreadcrumb>;

const BOOKING = '9f1c2b3a-1111-4222-8333-444455556666';
const query = { source: 'query' as const, key: ['reserveNI', 'bookings', 'list', 'token-abc', '2026-12-05'] };
const mutation = { source: 'mutation' as const, key: undefined };

function apiError(status: number, method = 'GET', path = `/api/venue/bookings/${BOOKING}?x=1`, body?: unknown) {
  return new ApiError('Something went wrong', status, body, `${method} ${path.split('?')[0]} ${status}: x`, { method, path });
}

beforeEach(() => {
  mockCapture.mockReset();
  mockBreadcrumb.mockReset();
  resetApiFailureReportingForTests();
});

describe('routePathWithoutIds', () => {
  it('drops the origin, the query and the fragment', () => {
    expect(routePathWithoutIds('https://api.test/api/venue/bookings/list?date=2026-12-05#x')).toBe('/api/venue/bookings/list');
  });

  it('replaces UUIDs, numbers, dates and long tokens with :id', () => {
    expect(routePathWithoutIds(`/api/venue/bookings/${BOOKING}/move`)).toBe('/api/venue/bookings/:id/move');
    expect(routePathWithoutIds('/api/venue/day/2026-12-05/42')).toBe('/api/venue/day/:id/:id');
    expect(routePathWithoutIds('/manage/abcdefghijklmnopqrstuvwxyz/cancel')).toBe('/manage/:id/cancel');
  });

  it('keeps plain route words, including ones with a short number', () => {
    expect(routePathWithoutIds('/api/v1/venue/staff/me')).toBe('/api/v1/venue/staff/me');
  });
});

describe('classifyApiFailure', () => {
  it('names a 5xx a server fault, with method, route and status', () => {
    expect(classifyApiFailure(apiError(500, 'PATCH'), mutation)).toEqual({
      kind: 'server',
      method: 'PATCH',
      route: '/api/venue/bookings/:id',
      status: 500,
    });
  });

  it('reads the request from the detail when the error does not carry it', () => {
    const err = new ApiError('x', 503, undefined, `POST /api/venue/bookings/${BOOKING}/notes 503: down`);
    expect(classifyApiFailure(err, query)).toMatchObject({ kind: 'server', method: 'POST', route: '/api/venue/bookings/:id/notes' });
  });

  it('names status 0 and 408 network failures', () => {
    expect(classifyApiFailure(apiError(0), query).kind).toBe('network');
    expect(classifyApiFailure(apiError(408), query).kind).toBe('network');
    expect(classifyApiFailure(new TypeError('Network request failed'), query).kind).toBe('network');
  });

  it('names a 4xx a refusal', () => {
    expect(classifyApiFailure(apiError(404), query).kind).toBe('refused');
    expect(classifyApiFailure(apiError(409, 'POST'), mutation).kind).toBe('refused');
  });

  it('names a site switch and a cancelled request cancelled', () => {
    const switched = new ApiError('switched', 0, { error: 'x', code: 'SITE_SWITCHED' });
    expect(classifyApiFailure(switched, query).kind).toBe('cancelled');
    const cancelled = Object.assign(new Error('cancelled'), { name: 'CancelledError' });
    expect(classifyApiFailure(cancelled, query).kind).toBe('cancelled');
  });

  it('names a wrong-shaped answer unreadable, keyed on the cache key words only', () => {
    const zod = Object.assign(new Error('bad'), { name: 'ZodError' });
    expect(classifyApiFailure(zod, query)).toEqual({ kind: 'unreadable', method: 'QUERY', route: 'reserveNI/bookings/list', status: 'ZodError' });
    expect(classifyApiFailure(new TypeError("Cannot read properties of undefined (reading 'id')"), query).kind).toBe('unreadable');
  });

  it('names an error that was already reported where it happened unreadable', () => {
    const err = apiError(502);
    markReported(err);
    expect(classifyApiFailure(err, query).kind).toBe('unreadable');
  });

  it('leaves any other thrown error as other', () => {
    expect(classifyApiFailure(new Error('No business chosen'), query).kind).toBe('other');
  });
});

describe('reportQueryFailure', () => {
  it('reports a server fault once per method, route and status in a session', () => {
    reportQueryFailure(apiError(500), query);
    reportQueryFailure(apiError(500, 'GET', '/api/venue/bookings/aaaaaaaa-1111-4222-8333-444455556666'), query);
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture.mock.calls[0]![1]).toEqual({
      scope: 'api.server',
      source: 'query',
      method: 'GET',
      route: '/api/venue/bookings/:id',
      status: 500,
    });
    // The repeat still leaves a breadcrumb.
    expect(mockBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('reports again for a different status, method or route', () => {
    reportQueryFailure(apiError(500), query);
    reportQueryFailure(apiError(502), query);
    reportQueryFailure(apiError(500, 'PATCH'), mutation);
    reportQueryFailure(apiError(500, 'GET', '/api/venue/clients'), query);
    expect(mockCapture).toHaveBeenCalledTimes(4);
  });

  it('leaves only a breadcrumb for network failures and refusals', () => {
    reportQueryFailure(apiError(0), query);
    reportQueryFailure(apiError(408), query);
    reportQueryFailure(apiError(404), query);
    reportQueryFailure(apiError(422, 'POST'), mutation);
    expect(mockCapture).not.toHaveBeenCalled();
    expect(mockBreadcrumb).toHaveBeenCalledTimes(4);
    expect(mockBreadcrumb.mock.calls[2]).toEqual([
      'GET /api/venue/bookings/:id failed (404)',
      'api.refused',
      { source: 'query', method: 'GET', route: '/api/venue/bookings/:id', status: 404 },
    ]);
  });

  it('does not report an unreadable answer apiFetch already reported', () => {
    const err = apiError(502);
    markReported(err);
    reportQueryFailure(err, query);
    expect(mockCapture).not.toHaveBeenCalled();
    expect(mockBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('reports an answer in the wrong shape once', () => {
    reportQueryFailure(new TypeError("Cannot read properties of undefined (reading 'id')"), query);
    reportQueryFailure(new TypeError("Cannot read properties of null (reading 'name')"), query);
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture.mock.calls[0]![1]).toMatchObject({ scope: 'api.unreadable', method: 'QUERY', route: 'reserveNI/bookings/list' });
  });

  it('says nothing at all for a cancelled request', () => {
    reportQueryFailure(Object.assign(new Error('x'), { name: 'CancelledError' }), query);
    expect(mockCapture).not.toHaveBeenCalled();
    expect(mockBreadcrumb).not.toHaveBeenCalled();
  });

  it('never throws, even if reporting does', () => {
    mockCapture.mockImplementationOnce(() => {
      throw new Error('sdk down');
    });
    expect(() => reportQueryFailure(apiError(500), query)).not.toThrow();
  });
});

describe('the app query client wiring', () => {
  it('sends failed queries and writes through reportQueryFailure', async () => {
    const { QueryClient } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');
    const { createReportingCaches } = require('@/lib/queries/queryClient') as typeof import('@/lib/queries/queryClient');
    // No garbage-collection timers left running after the test.
    const client = new QueryClient({
      ...createReportingCaches(),
      defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
    });

    await client
      .fetchQuery({ queryKey: ['reserveNI', 'clients'], queryFn: () => Promise.reject(apiError(500, 'GET', '/api/venue/clients')) })
      .catch(() => undefined);
    await client
      .getMutationCache()
      .build(client, { gcTime: Infinity, mutationFn: () => Promise.reject(apiError(503, 'POST', '/api/venue/bookings')) })
      .execute(undefined)
      .catch(() => undefined);

    expect(mockCapture).toHaveBeenCalledTimes(2);
    expect(mockCapture.mock.calls[0]![1]).toMatchObject({ source: 'query', method: 'GET', route: '/api/venue/clients', status: 500 });
    expect(mockCapture.mock.calls[1]![1]).toMatchObject({ source: 'mutation', method: 'POST', route: '/api/venue/bookings', status: 503 });
    client.clear();
  });
});
