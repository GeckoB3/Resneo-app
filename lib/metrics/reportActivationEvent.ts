import { apiFetch } from '@/lib/api/client';

/** Events the web records the first time a business does them (web PL-1, `/api/venue/activation-events`). */
export type ClientActivationEvent = 'booking_link_copied' | 'booking_link_shared';

/**
 * Tells the server a staff member copied or shared the booking link, so ResNeo can see how new
 * businesses get to their first booking. Best effort: never throws, never awaited by the caller,
 * and an older web that does not know the route simply answers 404, which is ignored.
 */
export function reportActivationEvent(accessToken: string | null | undefined, event: ClientActivationEvent): void {
  if (!accessToken) return;
  void apiFetch<null>('/api/venue/activation-events', {
    accessToken,
    method: 'POST',
    body: JSON.stringify({ event }),
  }).catch(() => undefined);
}
