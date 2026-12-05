import { Badge } from '@/components/ui/Badge';
import { rowCardPill } from '@/lib/booking/card-list';
import { cardRowFrom } from '@/lib/booking/money-display-view';

/**
 * The card-on-file pill on list, roster and day-sheet rows (web Docs/card-on-file-plan.md §6.1):
 * "Protected", "Waiting for card", "Card not needed" or "Fee charged", in words, never colour
 * alone. Nothing for a booking without a card hold. The card state is the server's `money_display`
 * block's when the row has one (web codebase health plan §2.5), else the row's own `card_state`; a
 * row from an older server with neither falls back to its deposit status.
 */
export function CardStatePill({
  row,
}: {
  row: { card_state?: unknown; deposit_status?: string | null; money_display?: unknown };
}) {
  const pill = rowCardPill(cardRowFrom(row));
  if (!pill) return null;
  return <Badge label={pill.label} tone={pill.tone} />;
}
