import { useEffect, useState } from 'react';

import { ApiError, apiFetch, isApiErrorBody } from '@/lib/api/client';
import { bookingQuoteKey, parseBookingQuote, type BookingQuote, type BookingQuoteRequest } from '@/lib/booking/booking-quote';
import { isBackendConfigured } from '@/lib/env';
import { addBreadcrumb, captureMessage } from '@/lib/observability';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** How long the inputs must stay still before the quote is asked (a toggle tapped twice asks once). */
export const BOOKING_QUOTE_DEBOUNCE_MS = 250;

/** A quote stays good this long for the same inputs (going back and forth costs nothing). */
const QUOTE_FRESH_MS = 30_000;

/**
 * Answers by request, and requests in flight, shared by every screen asking (the visit's review
 * and its confirm step ask the same thing). Kept here rather than in React Query so a screen needs
 * no provider to fall back: without a quote it shows its local figures, as before.
 */
const answers = new Map<string, BookingQuote | null>();
const inFlight = new Map<string, Promise<BookingQuote | null>>();

/**
 * Set once a server shows it has no quote route (web before P4.2), so this run of the app stops
 * asking and keeps its local rules. See isMissingQuoteRoute.
 */
let quoteRouteMissing = false;

/**
 * Whether a failure means the server has no quote route at all, rather than the route answering.
 *
 * The route itself answers 404 with a JSON error (`{ error: 'Business not found' }`, web
 * `src/app/api/venue/bookings/quote/route.ts`); that is about this request, so the next one is
 * still asked. A server without the route answers 404 with no JSON error: an empty or error-less
 * body, or a platform's HTML or text page, which apiFetch turns into its unreadable-answer error
 * (status 502) with the real status in the detail.
 */
export function isMissingQuoteRoute(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 404) return !isApiErrorBody(error.body);
  return error.status === 502 && error.body === undefined && /\(404\)/.test(error.detail ?? '');
}

/** Set once this run has sent its one warning about falling back (see recordQuoteFallback). */
let fallbackWarned = false;

/** For tests: forget every answer, that the route was missing, and the warning sent. */
export function resetBookingQuotesForTests(): void {
  answers.clear();
  inFlight.clear();
  quoteRouteMissing = false;
  fallbackWarned = false;
}

/**
 * The screen fell back to the app's own copy of the rules. Each time is a breadcrumb; the first in
 * a run that is not just a dropped connection is also one warning event, so a server that stopped
 * quoting shows up in Sentry without an event per booking.
 */
function recordQuoteFallback(reason: 'failed' | 'unreadable', status: number | null): void {
  const context = { reason, status };
  addBreadcrumb('booking quote fell back to the local rules', 'booking.quote', context);
  const network = status === 0 || status === 408;
  if (network || fallbackWarned) return;
  fallbackWarned = true;
  captureMessage('Booking quote fell back to the local rules', 'warning', { scope: 'booking.quote', ...context });
}

/** Ask the server, once per request at a time; every failure answers null (the fallback). */
export function fetchBookingQuote(key: string, accessToken: string, expectedItems: number): Promise<BookingQuote | null> {
  if (answers.has(key)) return Promise.resolve(answers.get(key) ?? null);
  const pending = inFlight.get(key);
  if (pending) return pending;
  const asked = apiFetch<unknown>('/api/venue/bookings/quote', { accessToken, method: 'POST', body: key })
    .then((body) => {
      const quote = parseBookingQuote(body, expectedItems);
      if (!quote) recordQuoteFallback('unreadable', null);
      return quote;
    })
    .catch((error: unknown) => {
      if (isMissingQuoteRoute(error)) quoteRouteMissing = true;
      recordQuoteFallback('failed', error instanceof ApiError ? error.status : null);
      return null;
    })
    .then((quote) => {
      answers.set(key, quote);
      // Forgotten after a while: a deadline or a price may have moved on since.
      setTimeout(() => {
        if (answers.get(key) === quote) answers.delete(key);
      }, QUOTE_FRESH_MS);
      inFlight.delete(key);
      return quote;
    });
  inFlight.set(key, asked);
  return asked;
}

/** What the screen reads: the quote for the inputs as they are now, or null (use the local rules). */
export interface BookingQuoteState {
  quote: BookingQuote | null;
  /** A quote is being asked for the current inputs; the screen shows its local figures meanwhile. */
  isLoading: boolean;
}

/**
 * POST /api/venue/bookings/quote (web codebase standards plan P4.2): the server's times, prices and
 * charges for a staff booking before it is made. `request` null asks nothing.
 *
 * The screen stays usable while it loads, as it was: until the quote for the CURRENT inputs is
 * here, `quote` is null and the screen shows its local figures. A quote for older inputs is never
 * shown. A server without the route (an older one), any refusal or a network failure is null too:
 * the fallback.
 */
export function useBookingQuote(request: BookingQuoteRequest | null): BookingQuoteState {
  const accessToken = useAccessToken();
  const key = bookingQuoteKey(request);
  const itemCount = request?.items.length ?? 0;
  const [answer, setAnswer] = useState<{ key: string; quote: BookingQuote | null } | null>(null);
  const asks = key !== null && accessToken !== null && !quoteRouteMissing && isBackendConfigured();
  // Inputs already answered (going back to them) are read straight from what is kept.
  const known = asks && key !== null && answers.has(key);

  useEffect(() => {
    if (!asks || key === null || accessToken === null || known) return;
    let live = true;
    const timer = setTimeout(() => {
      void fetchBookingQuote(key, accessToken, itemCount).then((quote) => {
        if (live) setAnswer({ key, quote });
      });
    }, BOOKING_QUOTE_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [asks, key, accessToken, itemCount, known]);

  if (!asks) return { quote: null, isLoading: false };
  if (known && key !== null) return { quote: answers.get(key) ?? null, isLoading: false };
  const current = answer !== null && answer.key === key ? answer.quote : null;
  return { quote: current, isLoading: answer === null || answer.key !== key };
}
