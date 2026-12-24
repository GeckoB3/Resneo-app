/**
 * Opening the app with no signal (AP-2, 23 Dec 2026), with the REAL Supabase library and a network
 * that fails, because the fault was in how its answer was read: a login it could not renew came back
 * as "no session", and someone whose diary was saved for that moment got the sign-in screen.
 */
import { act, renderHook } from '@testing-library/react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ReactNode } from 'react';

const mockStore = new Map<string, string>();
let mockClient: SupabaseClient;
jest.mock('@/lib/supabase', () => ({ getSupabase: () => mockClient, isSupabaseConfigured: () => true }));
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true, getWebUrl: () => 'https://web.test' }));
jest.mock('@/lib/push/registerDevice', () => ({ registerDevice: jest.fn(), unregisterDevice: jest.fn() }));
jest.mock('@/lib/analytics', () => ({
  ANALYTICS_EVENTS: new Proxy({}, { get: (_t, k) => String(k) }),
  track: jest.fn(),
  identify: jest.fn(),
  resetAnalytics: jest.fn(),
}));
jest.mock('@/lib/observability', () => ({ setObservabilityUser: jest.fn() }));
jest.mock('@/lib/auth/redirect', () => ({ getAuthCallbackRedirectUrl: () => 'resneo://callback' }));
const mockClearDiaries = jest.fn(async () => undefined);
jest.mock('@/lib/offline-diary/store', () => ({ clearAllOfflineDiaries: () => mockClearDiaries() }));
type NetListener = (s: { isConnected: boolean }) => void;
jest.mock('@react-native-community/netinfo', () => {
  // Made here because the app's query client subscribes as it is imported, before this file's own lines run.
  const net = { connected: true, listeners: new Set<NetListener>() };
  return {
    net,
    addEventListener: (listener: NetListener) => {
      net.listeners.add(listener);
      listener({ isConnected: net.connected });
      return () => net.listeners.delete(listener);
    },
  };
});
const mockNet = jest.requireMock<{ net: { connected: boolean; listeners: Set<NetListener> } }>(
  '@react-native-community/netinfo',
).net;
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { useAccessToken } from '@/lib/queries/useAccessToken';
import { __resetActiveSiteForTests, getChosenSiteId, isSiteOfferDue, setChosenSite, syncChosenSiteUser } from '@/lib/sites/active-site';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';

const KEY = 'sb-test-auth-token';
const SITE = '22222222-2222-4222-8222-222222222222';
const user = { id: 'user-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' };
const jwt = (tag: string) => `e30.${btoa(JSON.stringify({ tag })).replace(/=+$/, '')}.sig`;
function login(tag: string, secondsLeft: number) {
  const expires_at = Math.floor(Date.now() / 1000) + secondsLeft;
  return { access_token: jwt(tag), refresh_token: `r-${tag}`, token_type: 'bearer', expires_in: 3600, expires_at, user };
}

/** What the sign-in server does when asked to renew. */
let server: 'unreachable' | 'silent' | 'renews' | 'refuses' = 'unreachable';
const answerJson = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** Lets a renewal the test is holding back go through. */
let releaseRenewal: (() => void) | null = null;
const fetchStub = jest.fn(async (_url?: unknown, _init?: unknown) => {
  if (server === 'silent') {
    await new Promise<void>((resolve) => {
      releaseRenewal = resolve;
    });
    return answerJson(login('late', 3600), 200);
  }
  if (server === 'unreachable') throw new TypeError('Network request failed');
  if (server === 'refuses') return answerJson({ code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
  return answerJson(login('new', 3600), 200);
});

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
// Several screens read the token at launch, as in the app: each is a caller ahead of AuthProvider's own check.
const open = () =>
  renderHook(
    () => {
      const token = useAccessToken();
      useAccessToken();
      useAccessToken();
      return { auth: useAuth(), token };
    },
    { wrapper },
  );
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const setConnected = (connected: boolean) =>
  act(async () => {
    mockNet.connected = connected;
    for (const listener of [...mockNet.listeners]) listener({ isConnected: connected });
    await jest.advanceTimersByTimeAsync(50);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockStore.clear();
  mockNet.connected = true;
  mockNet.listeners.clear();
  mockClearDiaries.mockClear();
  fetchStub.mockClear();
  server = 'unreachable';
  __resetActiveSiteForTests();
  mockClient = createClient('https://test.supabase.co', 'anon', {
    global: { fetch: fetchStub as unknown as typeof fetch },
    auth: {
      storageKey: KEY,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: {
        getItem: async (k: string) => mockStore.get(k) ?? null,
        setItem: async (k: string, v: string) => void mockStore.set(k, v),
        removeItem: async (k: string) => void mockStore.delete(k),
      },
    },
  });
});
afterEach(async () => {
  await mockClient.auth.stopAutoRefresh();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const saveExpiredLogin = () => mockStore.set(KEY, JSON.stringify(login('old', -3600)));

it('no signal, login expired an hour ago: still signed in, at once, and nothing is sent with the old token', async () => {
  saveExpiredLogin();
  mockNet.connected = false;
  const { result } = await open();
  await pass(100);
  expect(result.current.auth.isLoading).toBe(false);
  expect(result.current.auth.user?.id).toBe('user-1');
  expect(result.current.auth.waitingForConnection).toBe(true);
  expect(result.current.token).toBeNull();
  // The library gives up its own tries in the meantime; that changes nothing.
  await pass(120_000);
  expect(result.current.auth.user?.id).toBe('user-1');
  expect(result.current.auth.sessionExpired).toBe(false);
  expect(result.current.token).toBeNull();
  expect(mockClearDiaries).not.toHaveBeenCalled();
});

it('Wi-Fi with no internet: the saved login stands in after a few seconds, and stays', async () => {
  saveExpiredLogin();
  const { result } = await open();
  await pass(5_000);
  expect(result.current.auth.isLoading).toBe(true);
  await pass(2_000);
  expect(result.current.auth.isLoading).toBe(false);
  expect(result.current.auth.user?.id).toBe('user-1');
  await pass(300_000);
  expect(result.current.auth.isLoading).toBe(false);
  expect(result.current.auth.user?.id).toBe('user-1');
  expect(result.current.auth.waitingForConnection).toBe(true);
});

it('renews by itself when the signal returns, on the same site, without offering the site picker', async () => {
  saveExpiredLogin();
  mockNet.connected = false;
  syncChosenSiteUser('user-1');
  await setChosenSite(SITE);
  const { result } = await open();
  await pass(60_000);
  server = 'renews';
  await setConnected(true);
  await pass(35_000);
  expect(result.current.auth.waitingForConnection).toBe(false);
  expect(result.current.auth.session?.access_token).toBe(jwt('new'));
  expect(result.current.token).toBe(jwt('new'));
  expect(getChosenSiteId()).toBe(SITE);
  expect(isSiteOfferDue()).toBe(false);
});

it('Try again renews it when the server can be reached', async () => {
  saveExpiredLogin();
  const { result } = await open();
  await pass(120_000);
  server = 'renews';
  await act(async () => {
    void result.current.auth.retryConnection();
    await jest.advanceTimersByTimeAsync(35_000);
  });
  expect(result.current.auth.waitingForConnection).toBe(false);
  expect(result.current.token).toBe(jwt('new'));
});

it('Try again answers within seconds when there is still nothing there', async () => {
  saveExpiredLogin();
  const { result } = await open();
  await pass(7_000);
  let answered = false;
  await act(async () => {
    void result.current.auth.retryConnection().then(() => (answered = true));
    await jest.advanceTimersByTimeAsync(9_000);
  });
  expect(answered).toBe(true);
  expect(result.current.auth.waitingForConnection).toBe(true);
});

it('internet back with no change of Wi-Fi: renews by itself', async () => {
  saveExpiredLogin();
  const { result } = await open();
  await pass(90_000);
  server = 'renews';
  await pass(35_000);
  expect(result.current.token).toBe(jwt('new'));
  expect(result.current.auth.waitingForConnection).toBe(false);
});

it('a login the server refuses when the signal returns ends the session and deletes the saved diary', async () => {
  saveExpiredLogin();
  mockNet.connected = false;
  const { result } = await open();
  await pass(60_000);
  server = 'refuses';
  await setConnected(true);
  await pass(35_000);
  expect(result.current.auth.session).toBeNull();
  expect(result.current.auth.waitingForConnection).toBe(false);
  expect(result.current.auth.sessionExpired).toBe(true);
  expect(mockClearDiaries).toHaveBeenCalled();
});

it('nobody signed in and no signal: the sign-in screen, as before', async () => {
  mockNet.connected = false;
  const { result } = await open();
  await pass(100);
  expect(result.current.auth.isLoading).toBe(false);
  expect(result.current.auth.session).toBeNull();
  expect(result.current.auth.waitingForConnection).toBe(false);
});

it('a login that has not expired opens straight away with no signal, and is not marked as waiting', async () => {
  mockStore.set(KEY, JSON.stringify(login('good', 3600)));
  mockNet.connected = false;
  const { result } = await open();
  await pass(100);
  expect(result.current.token).toBe(jwt('good'));
  expect(result.current.auth.waitingForConnection).toBe(false);
});

describe('signing out', () => {
  const signOut = async (result: { current: { auth: ReturnType<typeof useAuth> } }, ms: number) => {
    let done = false;
    await act(async () => {
      void result.current.auth.signOut().then(() => (done = true));
      await jest.advanceTimersByTimeAsync(ms);
    });
    return done;
  };
  const expectSignedOut = (result: { current: { auth: ReturnType<typeof useAuth>; token: string | null } }) => {
    expect(result.current.auth.session).toBeNull();
    expect(result.current.auth.waitingForConnection).toBe(false);
    // They asked for it, so no "your session ended" notice.
    expect(result.current.auth.sessionExpired).toBe(false);
    expect(result.current.token).toBeNull();
    expect(mockStore.has(KEY)).toBe(false);
    expect(mockClearDiaries).toHaveBeenCalled();
  };

  it('no signal: signs out on the phone, and stays signed out when the app is opened again', async () => {
    mockStore.set(KEY, JSON.stringify(login('good', 3600)));
    mockNet.connected = false;
    const { result, unmount } = await open();
    await pass(100);
    expect(result.current.auth.user?.id).toBe('user-1');
    expect(await signOut(result, 100)).toBe(true);
    expectSignedOut(result);
    await unmount();
    const again = await open();
    await pass(10_000);
    expect(again.result.current.auth.isLoading).toBe(false);
    expect(again.result.current.auth.session).toBeNull();
  });

  it('no signal and the login has expired: signs out just the same', async () => {
    saveExpiredLogin();
    mockNet.connected = false;
    const { result } = await open();
    await pass(100);
    expect(await signOut(result, 100)).toBe(true);
    expectSignedOut(result);
    await pass(120_000);
    expectSignedOut(result);
  });

  it('a server that never answers holds it up for seconds only', async () => {
    mockStore.set(KEY, JSON.stringify(login('good', 3600)));
    const { result } = await open();
    await pass(100);
    server = 'silent';
    expect(await signOut(result, 5_100)).toBe(true);
    expectSignedOut(result);
  });

  it('a renewal already on its way does not sign them back in when it lands', async () => {
    saveExpiredLogin();
    server = 'silent';
    const { result } = await open();
    await pass(7_000);
    expect(result.current.auth.user?.id).toBe('user-1');
    const landRenewal = releaseRenewal;
    expect(landRenewal).not.toBeNull();
    expect(await signOut(result, 5_100)).toBe(true);
    await act(async () => {
      landRenewal?.();
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expectSignedOut(result);
  });

  it('with a connection: the server is told, with their own token, and signing in again works', async () => {
    mockStore.set(KEY, JSON.stringify(login('good', 3600)));
    server = 'renews';
    const { result } = await open();
    await pass(100);
    expect(await signOut(result, 100)).toBe(true);
    expectSignedOut(result);
    const call = fetchStub.mock.calls.find(([url]) => String(url).includes('/logout'));
    expect(String(call?.[0])).toContain('scope=global');
    expect(new Headers((call?.[1] as RequestInit).headers).get('authorization')).toBe(`Bearer ${jwt('good')}`);
    await act(async () => {
      void mockClient.auth.signInWithPassword({ email: 'a@example.com', password: 'x' });
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(result.current.auth.user?.id).toBe('user-1');
    expect(result.current.token).toBe(jwt('new'));
  });
});
