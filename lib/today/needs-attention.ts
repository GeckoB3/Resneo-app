/**
 * How many things on Today need someone to act (web UX review AP-6): the count on the Calendar's
 * sun icon and in the More tab's badge, so a fee to charge or a booking waiting for payment is
 * seen without opening Today first.
 *
 * Only things that cost money or carry a legal duty count (owner, 3 Dec 2026: visits not yet
 * settled no longer do, and Close the day is gone). Each part counts exactly what its Today card
 * shows, by the card's own rule, and a card someone dismissed counts nothing (`dismissed-notices.ts`):
 *  - Fees to charge (admins): the fees listed;
 *  - Clients asking to be deleted (admins): the requests;
 *  - Stripe cannot take charges (admins): one warning;
 *  - Bookings waiting for a card: the served count;
 *  - Deposits still owed: the bookings waiting.
 * A part whose read failed, or that an older server does not answer, counts nothing, as its card
 * hides itself.
 */
export interface NeedsAttentionParts {
  feesToCharge: { count: number; items: readonly unknown[] } | null | undefined;
  erasureRequests: number;
  chargesOffWarning: boolean;
  waitingForCard: { available: boolean; count: number };
  depositsWaiting: { count?: number; items: readonly unknown[] } | null | undefined;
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

/**
 * The More tab's badge, capped at "9+" (UX audit VI-18): two digits covered the icon, and past a
 * handful the exact number says nothing more. The tab's spoken name still gives the whole count.
 */
export function tabBadgeLabel(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count > 9 ? '9+' : String(count);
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
