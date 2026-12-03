import { ApiError, apiFetch } from '@/lib/api/client';

/** The route that sends a cancellation message the server held for Undo (DD-3). */
export function cancellationNotifyPath(bookingId: string): string {
  return `/api/venue/bookings/${encodeURIComponent(bookingId)}/cancellation-notify`;
}

/**
 * POST /api/venue/bookings/{id}/cancellation-notify (Bearer): send the client's cancellation
 * message now. 204 when sent. A 404 is a web deploy older than the route, which sent the message at
 * cancel time already, so it reads as done. Anything else throws.
 */
export async function postCancellationNotify(accessToken: string | null, bookingId: string): Promise<void> {
  if (!accessToken) throw new Error('Missing access token');
  try {
    await apiFetch<unknown>(cancellationNotifyPath(bookingId), { accessToken, method: 'POST', body: '{}' });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    throw error;
  }
}
