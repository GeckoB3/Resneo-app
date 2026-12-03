/**
 * What Check out changed on an open sale to match its booking (web `refresh-booking-lines.ts`,
 * 3 Dec 2026), handed from the button that opened the sale to the sale screen, which shows it once.
 * A toast raised while the booking sheet closes was drawn behind it on Android, so the note lives on
 * the sale screen instead.
 */
import type { PosBookingChanges } from '@/lib/queries/usePos';

const pending = new Map<string, PosBookingChanges>();

export function rememberBookingChanges(saleId: string, changes: PosBookingChanges | null | undefined): void {
  if (!changes || (changes.updated.length === 0 && changes.check.length === 0)) return;
  pending.set(saleId, changes);
}

/** The note for this sale, if one is waiting. Reading it changes nothing, so a render may repeat it. */
export function peekBookingChanges(saleId: string): PosBookingChanges | null {
  return pending.get(saleId) ?? null;
}

/** Forget the note once the sale screen has shown it, so opening the sale later says nothing. */
export function forgetBookingChanges(saleId: string): void {
  pending.delete(saleId);
}

/** The note for this sale, once: it is forgotten as it is read. */
export function takeBookingChanges(saleId: string): PosBookingChanges | null {
  const changes = peekBookingChanges(saleId);
  forgetBookingChanges(saleId);
  return changes;
}
