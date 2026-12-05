/**
 * apiFetch checks answers against the web's response schemas (web codebase standards plan P4.5):
 * in development and tests only, never in a store build. A mismatch warns, naming the route and
 * each field, and never throws, so the screen gets the answer exactly as it would in production.
 */
import { ApiError, apiFetch, responseChecksEnabled, setResponseCheckModeForTests } from '@/lib/api/client';
import {
  CONTRACT_REPORT_ROUTES,
  describeContractIssues,
  resetContractReportsForTests,
} from '@/lib/api/contract-reports';
import * as schemas from '@/lib/api/response-schemas';
import { captureMessage } from '@/lib/observability';

jest.mock('@/lib/env', () => ({ getApiUrl: () => 'https://api.test', getWebUrl: () => 'https://web.test' }));
jest.mock('@/lib/observability', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
}));

const captureMessageMock = captureMessage as jest.Mock;
/** Let the check's `setTimeout(0)` run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

const ROW = {
  id: 'b1',
  booking_date: '2026-12-15',
  booking_time: '10:00:00',
  party_size: 1,
  status: 'Booked',
  guest_name: 'Ada Lovelace',
  deposit_status: null,
};

describe('apiFetch: response schemas', () => {
  const fetchMock = jest.fn();
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('is on under jest', () => {
    expect(responseChecksEnabled()).toBe(true);
  });

  it('says nothing when the answer matches, extra fields included', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { bookings: [{ ...ROW, added_by_a_newer_web: true }] }));

    const data = await apiFetch<{ bookings: unknown[] }>('/api/venue/bookings/list?date=2026-12-15', { accessToken: 't' });

    expect(data.bookings).toHaveLength(1);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('warns about a mismatch, naming the route and each field, and still returns the answer', async () => {
    const body = { bookings: [{ ...ROW, guest_name: undefined, party_size: '1' }] };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, body));

    const data = await apiFetch<{ bookings: unknown[] }>('/api/venue/bookings/list?date=2026-12-15', { accessToken: 't' });

    expect(data).toEqual(JSON.parse(JSON.stringify(body)));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const message = String(warnSpy.mock.calls[0]?.[0]);
    expect(message).toContain('GET /api/venue/bookings/list answered 200');
    expect(message).toContain('bookings.0.guest_name');
    expect(message).toContain('bookings.0.party_size');
  });

  it('picks the schema by method and path: a POST to the booking path is not the detail GET', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(201, { booking_id: 'b1' }));
    await apiFetch('/api/venue/bookings', { method: 'POST', body: '{}', accessToken: 't' });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { booking_id: 'b1' }));
    await apiFetch('/api/venue/bookings/b1', { accessToken: 't' });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0])).toContain('GET /api/venue/bookings/[id] answered 200');
  });

  it('checks a refusal against the refusal schema, and still throws the ApiError', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { oops: true }));

    const err = await apiFetch('/api/venue', { accessToken: 't' }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0])).toContain('GET /api/venue answered 500');
  });

  it('leaves routes with no schema alone', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, 'anything'));
    await apiFetch('/api/venue/waitlist', { accessToken: 't' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  describe('in a store build', () => {
    const g = globalThis as unknown as { __DEV__?: boolean };
    // Typed loosely: the app's env typing makes NODE_ENV a fixed union.
    const env = process.env as Record<string, string | undefined>;
    let dev: boolean | undefined;
    let nodeEnv: string | undefined;

    beforeEach(() => {
      dev = g.__DEV__;
      nodeEnv = env.NODE_ENV;
      g.__DEV__ = false;
      env.NODE_ENV = 'production';
    });

    afterEach(() => {
      g.__DEV__ = dev;
      env.NODE_ENV = nodeEnv;
    });

    it('skips the check', async () => {
      expect(responseChecksEnabled()).toBe(false);
      fetchMock.mockResolvedValueOnce(jsonResponse(200, { bookings: [{ id: 'b1' }] }));

      const data = await apiFetch<{ bookings: unknown[] }>('/api/venue/bookings/list?date=2026-12-15', { accessToken: 't' });

      expect(data.bookings).toHaveLength(1);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});

/**
 * The production soft contract check (codebase health plan 2.5): in a store build, the routes that
 * carry money are still checked, after the caller has the answer, and a mismatch goes to Sentry
 * with the zod paths and messages only.
 */
describe('apiFetch: contract reports in a store build', () => {
  const fetchMock = jest.fn();
  let warnSpy: jest.SpyInstance;
  const env = process.env as Record<string, string | undefined>;
  const BOOKING = '9f1c2b3a-1111-4222-8333-444455556666';

  beforeEach(async () => {
    // Let any check an earlier test left waiting run first, so it lands outside this test.
    await flush();
    fetchMock.mockReset();
    captureMessageMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    resetContractReportsForTests();
    setResponseCheckModeForTests('store');
    delete env.EXPO_PUBLIC_CONTRACT_REPORTS;
  });

  afterEach(() => {
    warnSpy.mockRestore();
    setResponseCheckModeForTests(null);
    delete env.EXPO_PUBLIC_CONTRACT_REPORTS;
    jest.restoreAllMocks();
  });

  const badList = { bookings: [{ ...ROW, party_size: '1' }] };

  it('every route on the allow-list has a schema', () => {
    const written = new Set(schemas.RESPONSE_CONTRACTS.map((c) => `${c.method} ${c.path}`));
    for (const route of CONTRACT_REPORT_ROUTES) expect(written.has(route)).toBe(true);
  });

  it('reports a mismatch once per route and outcome, after the caller has the answer, leaving it unchanged', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, badList));

    const data = await apiFetch('/api/venue/bookings/list?date=2026-12-15', { accessToken: 't' });
    expect(data).toEqual(badList);
    // Not yet: the check waits for setTimeout(0).
    expect(captureMessageMock).not.toHaveBeenCalled();
    await flush();
    await apiFetch('/api/venue/bookings/list?date=2026-12-16', { accessToken: 't' });
    await flush();

    expect(warnSpy).not.toHaveBeenCalled();
    expect(captureMessageMock).toHaveBeenCalledTimes(1);
    const [message, level, extra, grouping] = captureMessageMock.mock.calls[0]!;
    expect(message).toBe('[api-contract] GET /api/venue/bookings/list 200');
    expect(level).toBe('warning');
    expect(extra).toMatchObject({ route: '/api/venue/bookings/list', method: 'GET', status: 200, issue_count: 1 });
    expect(extra.issues).toContain('bookings.0.party_size');
    expect(grouping).toEqual({
      tags: { route: '/api/venue/bookings/list' },
      fingerprint: ['api-contract', 'GET', '/api/venue/bookings/list'],
    });
  });

  it("checks the calendar grid now that it has a schema: a money block of the wrong shape is reported", async () => {
    const grid = {
      calendars: [{ dates: [{ bookings: [{ id: BOOKING, card_state: null, money_display: { v: 1, currency: 'USD' } }] }] }],
    };
    fetchMock.mockResolvedValue(jsonResponse(200, grid));
    const data = await apiFetch('/api/venue/calendar-grid?date=2026-12-15', { accessToken: 't' });
    expect(data).toEqual(grid);
    await flush();
    expect(captureMessageMock).toHaveBeenCalledTimes(1);
    const [message, , extra] = captureMessageMock.mock.calls[0]!;
    expect(message).toBe('[api-contract] GET /api/venue/calendar-grid 200');
    expect(extra.issues).toContain('calendars.0.dates.0.bookings.0.money_display.currency');
    // Values never leave the device.
    expect(JSON.stringify(extra)).not.toContain('USD');
  });

  it('takes the ids out of the route, and counts a refusal apart from an answer', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { nothing: true }));
    await apiFetch(`/api/venue/bookings/${BOOKING}`, { accessToken: 't' });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { nope: true }));
    await apiFetch(`/api/venue/bookings/${BOOKING}`, { accessToken: 't' }).catch((e: unknown) => e);
    await flush();

    expect(captureMessageMock.mock.calls.map((c) => c[0])).toEqual([
      '[api-contract] GET /api/venue/bookings/:id 200',
      '[api-contract] GET /api/venue/bookings/:id 400',
    ]);
  });

  it('says nothing for a matching answer or a route off the allow-list', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { bookings: [ROW] }));
    await apiFetch('/api/venue/bookings/list', { accessToken: 't' });
    // GET /api/venue has a schema but is not on the allow-list.
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { wrong: true }));
    await apiFetch('/api/venue', { accessToken: 't' });
    await flush();

    expect(captureMessageMock).not.toHaveBeenCalled();
  });

  it('sends at most 10 reports in a session', async () => {
    const routes: [string, string][] = [
      ['GET', `/api/venue/bookings/${BOOKING}`],
      ['GET', '/api/venue/bookings/list'],
      ['POST', '/api/venue/bookings/quote'],
      ['POST', `/api/venue/bookings/${BOOKING}/deposit`],
      ['POST', `/api/venue/bookings/${BOOKING}/charge`],
      ['POST', `/api/venue/visits/${BOOKING}/charge-no-show`],
    ];
    for (const status of [200, 400]) {
      for (const [method, path] of routes) {
        fetchMock.mockResolvedValueOnce(jsonResponse(status, status === 200 ? 'not an object' : { nope: true }));
        await apiFetch(path, { method, accessToken: 't', ...(method === 'POST' ? { body: '{}' } : {}) }).catch(
          (e: unknown) => e,
        );
        await flush();
      }
    }

    expect(captureMessageMock).toHaveBeenCalledTimes(10);
  });

  it('never sends a value from the answer', async () => {
    const body = {
      bookings: [{ ...ROW, guest_name: 7700900123, card_state: 'Ada Lovelace, allergic to latex', party_size: 'Flat 4B' }],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, body));
    await apiFetch('/api/venue/bookings/list', { accessToken: 't' });
    await flush();

    expect(captureMessageMock).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(captureMessageMock.mock.calls[0]);
    for (const value of ['7700900123', 'Ada Lovelace', 'latex', 'Flat 4B', '2026-12-15', 'b1']) {
      expect(sent).not.toContain(value);
    }
    expect(sent).toContain('bookings.0.guest_name');
    expect(sent).toContain('bookings.0.card_state');
  });

  it('writes record keys that are not field names as :key, and never lists unexpected keys', () => {
    expect(
      describeContractIssues([
        { code: 'invalid_type', path: ['by_day', '2026-12-15', BOOKING, 0, 'price'], message: 'Invalid input' },
        { code: 'invalid_type', path: ['by_email', 'ada@example.com'], message: 'Invalid input' },
        { code: 'unrecognized_keys', path: [], message: 'Unrecognized key: "ada@example.com"' },
      ]),
    ).toEqual(['by_day.:key.:key.0.price: Invalid input', 'by_email.:key: Invalid input', '(body): Unrecognized keys']);
  });

  it('never throws, and still returns the answer, when the schema itself throws', async () => {
    jest.spyOn(schemas, 'findResponseContract').mockReturnValue({
      method: 'GET',
      path: '/api/venue/bookings/list',
      success: { safeParse: () => { throw new Error('schema bug'); } } as never,
      error: schemas.apiErrorSchema,
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { bookings: [ROW] }));

    const data = await apiFetch('/api/venue/bookings/list', { accessToken: 't' });
    await flush();

    expect(data).toEqual({ bookings: [ROW] });
    expect(captureMessageMock).not.toHaveBeenCalled();
  });

  it('never throws when the reporter itself throws', async () => {
    captureMessageMock.mockImplementation(() => {
      throw new Error('sentry down');
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, badList));

    await expect(apiFetch('/api/venue/bookings/list', { accessToken: 't' })).resolves.toEqual(badList);
    await flush();
    expect(captureMessageMock).toHaveBeenCalledTimes(1);
  });

  it('is off with EXPO_PUBLIC_CONTRACT_REPORTS=off', async () => {
    env.EXPO_PUBLIC_CONTRACT_REPORTS = 'off';
    fetchMock.mockResolvedValueOnce(jsonResponse(200, badList));
    await apiFetch('/api/venue/bookings/list', { accessToken: 't' });
    await flush();

    expect(captureMessageMock).not.toHaveBeenCalled();
  });

  it('a development build keeps the console warning and sends nothing', async () => {
    setResponseCheckModeForTests('dev');
    fetchMock.mockResolvedValueOnce(jsonResponse(200, badList));
    await apiFetch('/api/venue/bookings/list', { accessToken: 't' });
    await flush();

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0])).toContain('GET /api/venue/bookings/list answered 200');
    expect(captureMessageMock).not.toHaveBeenCalled();
  });
});
