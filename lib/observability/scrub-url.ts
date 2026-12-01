/**
 * Port of the web's `src/lib/monitoring/sentry-scrub.ts` (PUB-8): credentials in URLs never reach
 * Sentry. The app's fetch breadcrumbs carry API URLs such as `/api/venue/account-links/invite?token=`,
 * and sign-in callbacks carry `#access_token=` in the fragment, so both the query and the fragment
 * are filtered. Keep in step with the web file.
 */

const FILTERED = '[Filtered]';

const SECRET_PARAMS = new Set([
  'token',
  'hmac',
  't',
  'sig',
  'signature',
  'code',
  'key',
  'otp',
  'access_token',
  'refresh_token',
  'token_hash',
  'provider_token',
  'provider_refresh_token',
]);

const SECRET_PATHS: { prefix: string; segments: number; skip?: number }[] = [
  { prefix: '/manage/', skip: 1, segments: 1 },
  { prefix: '/confirm/', skip: 1, segments: 1 },
  { prefix: '/api/v1/manage-booking/', segments: 1 },
  { prefix: '/api/public/v/', segments: 1 },
  { prefix: '/api/public/compliance/forms/', segments: 1 },
  { prefix: '/p/forms/', segments: 1 },
  { prefix: '/pay/fee/', segments: 1 },
  { prefix: '/pay/s/', segments: 1 },
  { prefix: '/order/', segments: 1 },
  { prefix: '/v/', segments: 1 },
  { prefix: '/r/', segments: 1 },
  { prefix: '/c/', segments: 1 },
  { prefix: '/s/', segments: 1 },
  { prefix: '/cr/', segments: 1 },
];

function scrubPath(path: string): string {
  for (const { prefix, segments, skip = 0 } of SECRET_PATHS) {
    if (!path.startsWith(prefix)) continue;
    const parts = path.slice(prefix.length).split('/');
    for (let i = skip; i < skip + segments && i < parts.length; i++) {
      if (parts[i]) parts[i] = FILTERED;
    }
    return prefix + parts.join('/');
  }
  return path;
}

/** "a=1&token=x" (with or without a leading "?" or "#") with credential values filtered. */
export function scrubParams(params: string): string {
  const lead = params.startsWith('?') || params.startsWith('#') ? params[0] : '';
  const body = lead ? params.slice(1) : params;
  if (!body) return params;
  return (
    lead +
    body
      .split('&')
      .map((pair) => {
        const eq = pair.indexOf('=');
        if (eq < 0) return pair;
        let name = pair.slice(0, eq);
        try {
          name = decodeURIComponent(name);
        } catch {
          // keep the raw name
        }
        return SECRET_PARAMS.has(name.toLowerCase()) ? `${pair.slice(0, eq)}=${FILTERED}` : pair;
      })
      .join('&')
  );
}

/** A full or relative URL with credential path segments, query values and fragment values filtered. */
export function scrubUrl(url: string): string {
  if (!url) return url;
  const hashAt = url.indexOf('#');
  const hash = hashAt >= 0 ? scrubParams(url.slice(hashAt)) : '';
  const beforeHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const queryAt = beforeHash.indexOf('?');
  const base = queryAt >= 0 ? beforeHash.slice(0, queryAt) : beforeHash;
  const query = queryAt >= 0 ? scrubParams(beforeHash.slice(queryAt)) : '';
  const origin = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/i.exec(base)?.[0] ?? '';
  const path = base.slice(origin.length);
  return origin + (path.startsWith('/') ? scrubPath(path) : path) + query + hash;
}

type Crumb = { data?: Record<string, unknown> } & Record<string, unknown>;
type SentryEventLike = { request?: { url?: unknown; query_string?: unknown }; breadcrumbs?: Crumb[] } & Record<
  string,
  unknown
>;

/** `beforeBreadcrumb`: fetch, xhr and navigation breadcrumbs carry URLs. */
export function scrubBreadcrumb<T extends Crumb>(breadcrumb: T): T {
  const data = breadcrumb.data;
  if (data) {
    for (const key of ['url', 'to', 'from']) {
      if (typeof data[key] === 'string') data[key] = scrubUrl(data[key] as string);
    }
  }
  return breadcrumb;
}

/** `beforeSend` / `beforeSendTransaction`: the request URL, query string and breadcrumbs. */
export function scrubEvent<T extends SentryEventLike>(event: T): T {
  if (event.request) {
    if (typeof event.request.url === 'string') event.request.url = scrubUrl(event.request.url);
    if (typeof event.request.query_string === 'string') {
      event.request.query_string = scrubParams(event.request.query_string);
    }
  }
  if (Array.isArray(event.breadcrumbs)) event.breadcrumbs = event.breadcrumbs.map((b) => scrubBreadcrumb(b));
  return event;
}
