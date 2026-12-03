/**
 * AP-8: the one-tap web sign-in. A web page that needs a session opens through a hand-off link;
 * any failure falls back to the page as before, silently, except offline.
 */
const mockOpenBrowser = jest.fn((..._a: unknown[]) => Promise.resolve({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...a: unknown[]) => mockOpenBrowser(...a) }));

const mockRawFetch = jest.fn();
const mockRefresh = jest.fn(async (_t: string): Promise<string | null> => null);
jest.mock('@/lib/api/client', () => ({
  apiRawFetch: (...a: unknown[]) => mockRawFetch(...a),
  refreshExpiredAccessToken: (t: string) => mockRefresh(t),
}));

let mockConnected: boolean | null = true;
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: () => Promise.resolve({ isConnected: mockConnected }) },
}));

jest.mock('@/lib/queries/useAccessToken', () => ({ currentAccessToken: () => 'cached-token' }));

import {
  isWebHandoffUrl,
  needsWebSignIn,
  openWebDashboard,
  requestWebHandoffUrl,
  toWebPath,
  WEB_HANDOFF_ROUTE,
} from './openWebDashboard';

const WEB = 'https://www.resneo.test';
const API = 'https://api.resneo.test';
const TOKEN = 'A'.repeat(43);
const HANDOFF = `${WEB}/auth/handoff?t=${TOKEN}`;

function answer(status: number, body: unknown, html = false) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => {
      if (html) throw new SyntaxError('Unexpected token <');
      return body;
    },
  };
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_WEB_URL = WEB;
  process.env.EXPO_PUBLIC_API_URL = API;
  mockConnected = true;
  mockOpenBrowser.mockClear();
  mockRawFetch.mockReset();
  mockRefresh.mockReset();
  mockRefresh.mockResolvedValue(null);
});

describe('needsWebSignIn and toWebPath', () => {
  it('signs in for the dashboard, account and console only', () => {
    expect(needsWebSignIn('/dashboard')).toBe(true);
    expect(needsWebSignIn('/dashboard/settings?tab=plan&site=x')).toBe(true);
    expect(needsWebSignIn('/account/bookings')).toBe(true);
    expect(needsWebSignIn('/super')).toBe(true);
    expect(needsWebSignIn('/help/settings/calendars')).toBe(false);
    expect(needsWebSignIn('/book/salon')).toBe(false);
    expect(needsWebSignIn('//evil.com/dashboard')).toBe(false);
    expect(needsWebSignIn('/dashboardx')).toBe(false);
  });

  it('reduces a full URL on the web origin to its path, and nothing else', () => {
    expect(toWebPath(`${WEB}/dashboard/reports`)).toBe('/dashboard/reports');
    expect(toWebPath('/account')).toBe('/account');
    expect(toWebPath('https://evil.com/dashboard')).toBeNull();
    expect(toWebPath('mailto:a@b.test')).toBeNull();
    expect(toWebPath('//evil.com')).toBeNull();
  });
});

describe('isWebHandoffUrl', () => {
  it('accepts only a hand-off link on the web or API origin', () => {
    expect(isWebHandoffUrl(HANDOFF)).toBe(true);
    expect(isWebHandoffUrl(`${API}/auth/handoff?t=${TOKEN}`)).toBe(true);
    expect(isWebHandoffUrl(`https://evil.com/auth/handoff?t=${TOKEN}`)).toBe(false);
    expect(isWebHandoffUrl(`${WEB}/dashboard?t=${TOKEN}`)).toBe(false);
    expect(isWebHandoffUrl(`${WEB}/auth/handoff?t=${TOKEN}&next=//evil.com`)).toBe(false);
    expect(isWebHandoffUrl(`${WEB}/auth/handoff?t=short`)).toBe(false);
    expect(isWebHandoffUrl(`http://www.resneo.test/auth/handoff?t=${TOKEN}`)).toBe(false);
    expect(isWebHandoffUrl(null)).toBe(false);
  });
});

describe('requestWebHandoffUrl', () => {
  it('posts the path with the Bearer to the hand-off route', async () => {
    mockRawFetch.mockResolvedValue(answer(200, { url: HANDOFF }));
    await expect(requestWebHandoffUrl('/dashboard/settings?tab=plan', 'tok-1')).resolves.toBe(HANDOFF);
    const [route, init] = mockRawFetch.mock.calls[0] as [string, { method: string; headers: Record<string, string>; body: string }];
    expect(route).toBe(WEB_HANDOFF_ROUTE);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok-1');
    expect(JSON.parse(init.body)).toEqual({ path: '/dashboard/settings?tab=plan' });
  });

  it('refreshes an expired token once on 401', async () => {
    mockRawFetch.mockResolvedValueOnce(answer(401, { code: 'UNAUTHENTICATED' })).mockResolvedValueOnce(answer(200, { url: HANDOFF }));
    mockRefresh.mockResolvedValue('tok-2');
    await expect(requestWebHandoffUrl('/dashboard', 'tok-1')).resolves.toBe(HANDOFF);
    expect((mockRawFetch.mock.calls[1] as [string, { headers: Record<string, string> }])[1].headers.Authorization).toBe('Bearer tok-2');
  });

  it('asks nothing for a help page or without a token', async () => {
    await expect(requestWebHandoffUrl('/help/getting-started', 'tok-1')).resolves.toBeNull();
    await expect(requestWebHandoffUrl('/dashboard', null)).resolves.toBeNull();
    expect(mockRawFetch).not.toHaveBeenCalled();
  });
});

describe('openWebDashboard', () => {
  it('opens the signed-in link when the web gives one', async () => {
    mockRawFetch.mockResolvedValue(answer(200, { url: HANDOFF }));
    await expect(openWebDashboard('/dashboard/settings?tab=plan')).resolves.toBe('signed-in');
    expect(mockOpenBrowser).toHaveBeenCalledTimes(1);
    expect(mockOpenBrowser).toHaveBeenCalledWith(HANDOFF);
  });

  it.each([
    ['an older web (404 page)', () => mockRawFetch.mockResolvedValue(answer(404, null, true))],
    ['the rate limit (429)', () => mockRawFetch.mockResolvedValue(answer(429, { code: 'RATE_LIMITED' }))],
    ['a refused session (401, no refresh)', () => mockRawFetch.mockResolvedValue(answer(401, { code: 'UNAUTHENTICATED' }))],
    ['a server fault (500)', () => mockRawFetch.mockResolvedValue(answer(500, { code: 'INTERNAL_ERROR' }))],
    ['a network failure', () => mockRawFetch.mockRejectedValue(new TypeError('Network request failed'))],
    ['an answer pointing somewhere else', () => mockRawFetch.mockResolvedValue(answer(200, { url: 'https://evil.com/auth/handoff?t=' + TOKEN }))],
  ])('falls back quietly to the page as before on %s', async (_label, arrange) => {
    arrange();
    await expect(openWebDashboard('/dashboard/reports')).resolves.toBe('unauthenticated');
    expect(mockOpenBrowser).toHaveBeenCalledTimes(1);
    expect(mockOpenBrowser).toHaveBeenCalledWith(`${WEB}/dashboard/reports`);
  });

  it('opens a help page as it is, with no hand-off', async () => {
    await expect(openWebDashboard('/help/settings/calendars')).resolves.toBe('unauthenticated');
    expect(mockRawFetch).not.toHaveBeenCalled();
    expect(mockOpenBrowser).toHaveBeenCalledWith(`${WEB}/help/settings/calendars`);
  });

  it('accepts a full URL on the web origin', async () => {
    mockRawFetch.mockResolvedValue(answer(200, { url: HANDOFF }));
    await expect(openWebDashboard(`${WEB}/dashboard/reports`)).resolves.toBe('signed-in');
    expect(JSON.parse((mockRawFetch.mock.calls[0] as [string, { body: string }])[1].body)).toEqual({ path: '/dashboard/reports' });
  });

  it('offline: opens nothing and says so', async () => {
    mockConnected = false;
    await expect(openWebDashboard('/dashboard')).resolves.toBe('offline');
    expect(mockRawFetch).not.toHaveBeenCalled();
    expect(mockOpenBrowser).not.toHaveBeenCalled();
  });

  it('an unknown connection state is not offline', async () => {
    mockConnected = null;
    mockRawFetch.mockResolvedValue(answer(200, { url: HANDOFF }));
    await expect(openWebDashboard('/dashboard')).resolves.toBe('signed-in');
  });
});
