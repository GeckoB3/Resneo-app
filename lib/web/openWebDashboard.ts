import NetInfo from '@react-native-community/netinfo';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

import { apiRawFetch, refreshExpiredAccessToken } from '@/lib/api/client';
import { getApiUrl } from '@/lib/env';
import { currentAccessToken } from '@/lib/queries/useAccessToken';
import { webOrigin } from '@/lib/web/web-origin';

/**
 * Open a web-only page from the app already signed in (AP-8, web `Docs/MOBILE_API.md` "One-tap web
 * sign-in from the app").
 *
 * The app asks `POST /api/auth/web-handoff` for a single-use, 60-second link that signs the in-app
 * browser in as this person, then opens it. If anything about that fails (an older web answers 404,
 * the session is refused, the limit is reached, a timeout, an answer we do not expect), it opens the
 * page exactly as before, unauthenticated, and says nothing: the person can still sign in there.
 * Only when the phone is offline does it open nothing and report it, since the page could not load.
 *
 * Help-centre pages (`/help`) need no sign-in and never call the route.
 */

export const WEB_HANDOFF_ROUTE = '/api/auth/web-handoff';

/** Shown when the phone is offline. */
export const OPEN_WEB_OFFLINE_MESSAGE = "You're offline. Connect to the internet to open this on the web.";

/** Shown when no browser would open at all (as the More tab said before). */
export const OPEN_WEB_FAILED_MESSAGE = 'Could not open the browser.';

const HANDOFF_TIMEOUT_MS = 8_000;

/** Pages that need a session: the dashboard, the customer account, the platform console. */
const SIGNED_IN_ROOTS = ['/dashboard', '/account', '/super'] as const;

/** `scheme://host[:port]` of a URL, lower case, or null. */
function originOf(url: string): string | null {
  const match = /^(https?:\/\/[^/?#\s]+)/i.exec(url.trim());
  return match ? match[1].toLowerCase() : null;
}

/** A bare same-origin path (`/x`, never `//x`). */
function isBarePath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');
}

/** The pathname of a bare path, without query or hash. */
function pathnameOf(path: string): string {
  return path.split(/[?#]/)[0] ?? path;
}

/** Whether opening `path` needs the web sign-in: a bare path under the dashboard, account or console. */
export function needsWebSignIn(path: string): boolean {
  if (!isBarePath(path)) return false;
  const pathname = pathnameOf(path);
  return SIGNED_IN_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

/**
 * `urlOrPath` as a bare path when it is one, or a full URL on the web origin; null for anything
 * else (another site, a scheme such as `mailto:`).
 */
export function toWebPath(urlOrPath: string): string | null {
  const value = urlOrPath.trim();
  if (isBarePath(value)) return value;
  const origin = originOf(value);
  const web = originOf(webOrigin());
  if (!origin || !web || origin !== web) return null;
  const rest = value.slice(origin.length);
  if (rest === '') return '/';
  return isBarePath(rest) ? rest : null;
}

/**
 * A hand-off URL we are willing to open: `<web or API origin>/auth/handoff?t=<43-char token>` and
 * nothing else, so an unexpected answer can never send the browser somewhere else.
 */
export function isWebHandoffUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const match = /^(https?:\/\/[^/?#\s]+)\/auth\/handoff\?t=[A-Za-z0-9_-]{43}$/.exec(url);
  if (!match) return false;
  const origin = match[1].toLowerCase();
  if (!origin.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.)/.test(origin)) return false;
  const allowed = new Set<string>();
  const web = originOf(webOrigin());
  if (web) allowed.add(web);
  try {
    const api = originOf(getApiUrl());
    if (api) allowed.add(api);
  } catch {
    // No API URL configured: only the web origin counts.
  }
  return allowed.has(origin);
}

async function postHandoff(path: string, token: string): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HANDOFF_TIMEOUT_MS);
  try {
    return await apiRawFetch<Response>(WEB_HANDOFF_ROUTE, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ path }),
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask the web for a signed-in link to `path`. Null on ANY failure; the caller then opens the page
 * unauthenticated. An expired access token is refreshed and tried once more, as `apiFetch` does.
 * Never throws and never logs the link (it is a credential for its minute).
 */
export async function requestWebHandoffUrl(path: string, accessToken: string | null = currentAccessToken()): Promise<string | null> {
  if (!accessToken || !needsWebSignIn(path)) return null;
  try {
    let response = await postHandoff(path, accessToken);
    if (response?.status === 401) {
      const fresh = await refreshExpiredAccessToken(accessToken);
      if (!fresh) return null;
      response = await postHandoff(path, fresh);
    }
    if (!response || !response.ok) return null;
    const body = (await response.json().catch(() => null)) as { url?: unknown } | null;
    return isWebHandoffUrl(body?.url) ? body.url : null;
  } catch {
    return null;
  }
}

export type OpenWebResult = 'signed-in' | 'unauthenticated' | 'offline' | 'failed';

async function openInAppBrowser(url: string): Promise<boolean> {
  try {
    await WebBrowser.openBrowserAsync(url);
    return true;
  } catch {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Open `urlOrPath` (a bare web path, or a full URL on the web origin) in the in-app browser,
 * signed in where the page needs it. Says what happened; the caller shows a message for `offline`
 * and `failed` only.
 */
export async function openWebDashboard(
  urlOrPath: string,
  opts: { accessToken?: string | null } = {},
): Promise<OpenWebResult> {
  const state = await NetInfo.fetch().catch(() => null);
  if (state?.isConnected === false) return 'offline';

  const path = toWebPath(urlOrPath);
  const plain = path ? `${webOrigin()}${path}` : urlOrPath;
  const handoff = path ? await requestWebHandoffUrl(path, opts.accessToken ?? currentAccessToken()) : null;
  if (handoff && (await openInAppBrowser(handoff))) return 'signed-in';
  return (await openInAppBrowser(plain)) ? 'unauthenticated' : 'failed';
}
