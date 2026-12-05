/**
 * Which failed requests reach Sentry, and how often (codebase health review, 5 Dec 2026, item 3.2).
 *
 * The query and mutation caches hand every failure here (`lib/queries/queryClient.ts`).
 *
 * - A server error (5xx) or an answer the app could not read (not JSON, or the wrong shape) is a
 *   fault someone should look at: it is reported with `captureException`, naming the method, the
 *   route (ids taken out) and the status.
 * - A network failure (status 0, a timeout's 408, offline, a cancelled request) and a 4xx refusal
 *   are what phones on bad signal and people entering the wrong thing produce every day: they
 *   become breadcrumbs only, so they ride along with the next real report.
 * - At most ONE report per (kind, method, route, status) in a session. A broken route polled every
 *   30 seconds by a hundred phones must not become thousands of events.
 *
 * Duck-typed against `ApiError` (name + numeric status) rather than `instanceof`, so this module
 * never imports `lib/api/client`, which imports it.
 */
import { addBreadcrumb, captureException, type ObservabilityContext } from '@/lib/observability';

export type ApiFailureKind = 'server' | 'unreadable' | 'network' | 'refused' | 'cancelled' | 'other';

export type ApiFailure = {
  kind: ApiFailureKind;
  /** `GET`, `POST`, ...; `QUERY` / `MUTATION` when the error does not say which request failed. */
  method: string;
  /** The API route with ids, dates and tokens replaced by `:id`; or the cache key's leading words. */
  route: string;
  /** The HTTP status, or the error's name when there is none. */
  status: number | string;
};

export type FailureSource = {
  source: 'query' | 'mutation';
  /** The query or mutation key, for errors that carry no request (only its leading words are kept). */
  key?: readonly unknown[] | undefined;
};

type ApiErrorLike = Error & {
  status: number;
  body?: unknown;
  detail?: string;
  request?: { method: string; path: string };
};

const SITE_SWITCHED_CODE = 'SITE_SWITCHED';
const METHODS = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/\S*)/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NETWORK_MESSAGE = /network request failed|failed to fetch|load failed|network error|internet connection/i;

/** Errors that already reached Sentry where they happened (an unreadable answer in apiFetch). */
const alreadyReported = new WeakSet<object>();
/** Keys of reports sent this session. */
const reportedKeys = new Set<string>();

function isApiErrorLike(error: unknown): error is ApiErrorLike {
  return (
    error instanceof Error &&
    error.name === 'ApiError' &&
    typeof (error as { status?: unknown }).status === 'number'
  );
}

/**
 * An API path without its origin, query, fragment or anything that identifies a record: UUIDs,
 * numbers, dates and long opaque tokens become `:id`, so `/api/venue/bookings/9f1c.../move` and the
 * same route for another booking group (and de-duplicate) as one.
 */
export function routePathWithoutIds(pathOrUrl: string): string {
  let path = pathOrUrl.trim();
  const origin = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/i.exec(path);
  if (origin) path = path.slice(origin[0].length);
  path = path.split(/[?#]/)[0] ?? '';
  if (!path.startsWith('/')) path = `/${path}`;
  const segments = path.split('/').map((segment) => {
    if (segment === '') return segment;
    if (UUID.test(segment)) return ':id';
    if (/\d/.test(segment) && (segment.length >= 6 || /^\d+$/.test(segment))) return ':id';
    if (segment.length >= 20) return ':id';
    return segment;
  });
  return segments.join('/') || '/';
}

/** The leading plain words of a cache key (`reserveNI/bookings/list`), never ids, tokens or search text. */
function keyRoute(key: readonly unknown[] | undefined): string {
  if (!key || key.length === 0) return 'unknown';
  const words: string[] = [];
  for (const part of key) {
    if (typeof part !== 'string' || !/^[a-zA-Z][a-zA-Z-]{0,40}$/.test(part)) break;
    words.push(part);
    if (words.length === 3) break;
  }
  return words.length > 0 ? words.join('/') : 'unknown';
}

function requestOf(error: ApiErrorLike): { method: string; route: string } | null {
  if (error.request) {
    return { method: error.request.method.toUpperCase(), route: routePathWithoutIds(error.request.path) };
  }
  // apiFetch writes `METHOD /path status: ...` (or `METHOD /path: ...`) into the detail.
  const match = typeof error.detail === 'string' ? METHODS.exec(error.detail) : null;
  if (match) return { method: match[1]!, route: routePathWithoutIds(match[2]!.replace(/:$/, '')) };
  return null;
}

/** Sort a failed request (or anything else a query or mutation threw) into a kind. */
export function classifyApiFailure(error: unknown, origin: FailureSource): ApiFailure {
  const fallbackMethod = origin.source === 'mutation' ? 'MUTATION' : 'QUERY';
  const fallbackRoute = keyRoute(origin.key);

  if (isApiErrorLike(error)) {
    const request = requestOf(error);
    const method = request?.method ?? fallbackMethod;
    const route = request?.route ?? fallbackRoute;
    const status = error.status;
    const code = (error.body as { code?: unknown } | null | undefined)?.code;
    let kind: ApiFailureKind;
    if (code === SITE_SWITCHED_CODE) kind = 'cancelled';
    else if (status === 0 || status === 408) kind = 'network';
    else if (alreadyReported.has(error)) kind = 'unreadable';
    else if (status >= 500) kind = 'server';
    else kind = 'refused';
    return { kind, method, route, status };
  }

  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : String(error);
  let kind: ApiFailureKind = 'other';
  if (name === 'CancelledError' || name === 'AbortError') kind = 'cancelled';
  else if (NETWORK_MESSAGE.test(message)) kind = 'network';
  // A body that is not JSON, or is JSON in a shape the code did not expect (a zod check failing,
  // or reading a field of something that is not there).
  else if (name === 'ZodError' || name === 'SyntaxError' || name === 'TypeError') kind = 'unreadable';
  return { kind, method: fallbackMethod, route: fallbackRoute, status: name };
}

function failureKey(failure: ApiFailure): string {
  return `${failure.kind}|${failure.method}|${failure.route}|${failure.status}`;
}

/**
 * True the first time this failure's key is seen this session, false after. Exported for apiFetch,
 * which reports an unreadable answer where it happens (it has the detail a cache does not).
 */
export function firstReportThisSession(failure: ApiFailure): boolean {
  const key = failureKey(failure);
  if (reportedKeys.has(key)) return false;
  reportedKeys.add(key);
  return true;
}

/** Mark an error as already reported, so the caches leave a breadcrumb rather than report it again. */
export function markReported(error: object): void {
  alreadyReported.add(error);
}

/**
 * Report a failed query or mutation: an event for a server fault or an unreadable answer (once per
 * key per session), a breadcrumb for everything else. Never throws.
 */
export function reportQueryFailure(error: unknown, origin: FailureSource): void {
  try {
    const failure = classifyApiFailure(error, origin);
    const context: ObservabilityContext = {
      source: origin.source,
      method: failure.method,
      route: failure.route,
      status: failure.status,
    };
    if (failure.kind === 'cancelled') return;
    const reportable = failure.kind === 'server' || failure.kind === 'unreadable';
    if (reportable && !alreadyReported.has(error as object) && firstReportThisSession(failure)) {
      captureException(error, { scope: `api.${failure.kind}`, ...context });
      return;
    }
    addBreadcrumb(`${failure.method} ${failure.route} failed (${failure.status})`, `api.${failure.kind}`, context);
  } catch {
    // Reporting must never break a query or a write.
  }
}

/** Forget what was reported (tests only). */
export function resetApiFailureReportingForTests(): void {
  reportedKeys.clear();
}
