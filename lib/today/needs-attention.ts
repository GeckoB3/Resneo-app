import { shouldShowCloseTheDay, type CloseTheDayResponse } from '@/lib/close-the-day/close-the-day';

/**
 * How many things on Today need someone to act (web UX review AP-6): the count on the Calendar's
 * sun icon and in the More tab's badge, so a fee to charge or a booking waiting for payment is
 * seen without opening Today first.
 *
 * Each part counts exactly what its Today card shows, by the card's own rule:
 *  - Close the day: only when the card would show (`shouldShowCloseTheDay`): today's unsettled
 *    visits once the day is over, earlier ones this week, and open sales from earlier days;
 *  - Fees to charge (admins): the fees listed;
 *  - Clients asking to be deleted (admins): the requests;
 *  - Stripe cannot take charges (admins): one warning;
 *  - Bookings waiting for a card: the served count;
 *  - Deposits still owed: the bookings waiting.
 * A part whose read failed, or that an older server does not answer, counts nothing, as its card
 * hides itself.
 */
export interface NeedsAttentionParts {
  closeTheDay: CloseTheDayResponse | null | undefined;
  feesToCharge: { count: number; items: readonly unknown[] } | null | undefined;
  erasureRequests: number;
  chargesOffWarning: boolean;
  waitingForCard: { available: boolean; count: number };
  depositsWaiting: { count?: number; items: readonly unknown[] } | null | undefined;
}

export function closeTheDayCount(data: CloseTheDayResponse | null | undefined): number {
  if (!data || !shouldShowCloseTheDay(data)) return 0;
  return (data.day_over ? data.visits.length : 0) + data.earlier_visits.length + data.stale_open_sales.length;
}

export function needsAttentionCount(parts: NeedsAttentionParts): number {
  const fees = parts.feesToCharge && parts.feesToCharge.count > 0 && parts.feesToCharge.items.length > 0
    ? parts.feesToCharge.count
    : 0;
  const deposits =
    parts.depositsWaiting && parts.depositsWaiting.items.length > 0
      ? parts.depositsWaiting.count || parts.depositsWaiting.items.length
      : 0;
  const cards = parts.waitingForCard.available ? Math.max(0, parts.waitingForCard.count) : 0;
  return (
    closeTheDayCount(parts.closeTheDay) +
    fees +
    Math.max(0, parts.erasureRequests) +
    (parts.chargesOffWarning ? 1 : 0) +
    cards +
    deposits
  );
}

/** The badge's text: nothing for none, "99+" past 99. */
export function attentionBadgeLabel(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count > 99 ? '99+' : String(count);
}

/** "1 thing needs your attention" / "3 things need your attention". */
export function attentionLine(count: number): string {
  return `${count} ${count === 1 ? 'thing needs' : 'things need'} your attention`;
}

/** The sun icon's screen-reader name, with the count when there is one. */
export function todayButtonLabel(count: number): string {
  if (count <= 0) return 'Open Today overview';
  return `Open Today overview, ${attentionLine(count)}`;
}
