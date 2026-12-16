import { useEffect, useState } from 'react';

import { ApiError, apiFetch } from '@/lib/api/client';
import type { BulkSmsQuoteFigures } from '@/lib/communications/bulk-sms-quote-copy';
import type { GuestMessageChannel } from '@/lib/communications/guest-message-channel';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** Who a bulk message goes to: the ticked clients, or the ticked bookings. */
export type BulkSmsTarget = { guest_ids: string[] } | { booking_ids: string[] };

/** An older server with no quote route: the sheet sends as it always did. */
export const QUOTE_ROUTE_MISSING = 'route-missing' as const;

/**
 * `POST /api/venue/messages/sms-quote` (web, 16 Dec 2026): the texts a bulk message sends, their
 * segments, the included segments left this billing period and the cost of the rest. Sends nothing.
 * Null when the cost could not be checked, so the sheet asks before texting anyway (review 16 Dec);
 * {@link QUOTE_ROUTE_MISSING} for a server that predates the route (404).
 */
export async function fetchBulkSmsQuote(
  accessToken: string | null,
  target: BulkSmsTarget,
  message: string,
  channel: GuestMessageChannel,
): Promise<BulkSmsQuoteFigures | typeof QUOTE_ROUTE_MISSING | null> {
  if (!accessToken) return null;
  try {
    return await apiFetch<BulkSmsQuoteFigures>('/api/venue/messages/sms-quote', {
      accessToken,
      method: 'POST',
      body: JSON.stringify({ ...target, message, channel }),
    });
  } catch (err) {
    return err instanceof ApiError && err.status === 404 ? QUOTE_ROUTE_MISSING : null;
  }
}

/** The running total under a bulk message: a moment after typing stops, only while SMS is chosen. */
export function useBulkSmsQuote(target: BulkSmsTarget, message: string, channel: GuestMessageChannel) {
  const accessToken = useAccessToken();
  const [quote, setQuote] = useState<BulkSmsQuoteFigures | null>(null);
  const text = message.trim();
  const includesSms = channel !== 'email';
  const key = JSON.stringify(target);
  useEffect(() => {
    if (!includesSms || !text) return;
    let live = true;
    const timer = setTimeout(() => {
      void fetchBulkSmsQuote(accessToken, JSON.parse(key) as BulkSmsTarget, text, channel).then((q) => {
        if (live) setQuote(q === QUOTE_ROUTE_MISSING ? null : q);
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [accessToken, key, text, channel, includesSms]);
  return { quote: includesSms && text ? quote : null, accessToken };
}
