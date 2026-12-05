/**
 * What the app's booking screens show for a booking's money: the server's `money_display` block
 * when the payload carries one (web Docs/codebase-health-plan.md §2.2 and §2.5), else the same
 * shape worked out here from today's rules, so a screen reads one shape either way (the P4.3
 * pattern: server answer first, local fallback for older servers).
 *
 * The local blocks keep today's words exactly, so an older server shows what it always did. The
 * server's words differ in places (it says "Deposit due £20.00" on a list row, "Deposit pending" in
 * the payments header); they are the web's, and the app now matches it.
 *
 * Collection gates (`canTakeInPersonPayment`, `checkChargeAmount`) stay on their own rules: this is
 * display only. Pure: no React.
 */
import { formatPence, getActiveVenueCurrency, venueCurrencyCode } from '@/lib/format';
import { getActiveFormatConfig } from '@/lib/i18n';
import { fillMoney } from '@/lib/money/format-money';
import {
  depositPillAppliesToStatus,
  depositPillWord,
  showDepositFailedPill,
  showDepositPendingPill,
} from '@/lib/booking/booking-staff-indicators';
import { cardStateFromRow } from '@/lib/booking/card-hold';
import {
  bookingPaidInFull,
  buildPriceSummary,
  depositBadge,
  resolveBookingTotalPence,
  type DepositBadgeTone,
  type PriceSummaryRow,
} from '@/lib/payments/payment-display';
import type { BookingDetail, MoneyDisplay, MoneyLine } from '@/types/booking-detail';
import type { BookingListRow, MoneyBadge, MoneyDisplayRow } from '@/types/booking-list';

/** A block as the screens read it: the server's, or one worked out here (`fromServer` false). */
export type MoneyBlock<B extends MoneyDisplayRow> = B & { fromServer: boolean };

/** A row block (or a full one) this build can read. Older servers send none. */
export function isMoneyDisplayRow(value: unknown): value is MoneyDisplayRow {
  return value != null && typeof value === 'object' && (value as { v?: unknown }).v === 1;
}

/** A full block (GET `[id]` and `[id]/summary`): a row block with its lines. */
export function isMoneyDisplay(value: unknown): value is MoneyDisplay {
  return isMoneyDisplayRow(value) && Array.isArray((value as { lines?: unknown }).lines);
}

/**
 * The server's block when `money_display?.v === 1` (and `accept` agrees it is the shape the screen
 * needs), else `local()`.
 */
export function moneyFrom<B extends MoneyDisplayRow>(
  booking: { money_display?: unknown } | null | undefined,
  local: () => B,
  accept: (value: unknown) => value is B = isMoneyDisplayRow as (value: unknown) => value is B,
): MoneyBlock<B> {
  const block = booking?.money_display;
  if (accept(block)) return { ...block, fromServer: true };
  return { ...local(), fromServer: false };
}

/** The currency `formatPence` uses when none is named: the signed-in business's, else the locale's. */
function activeCurrency(): 'GBP' | 'EUR' {
  return getActiveVenueCurrency() ?? venueCurrencyCode(getActiveFormatConfig().currency);
}

const DID_NOT_HAPPEN = ['Cancelled', 'No-Show'];
const LIVE = ['Pending', 'Booked', 'Confirmed', 'Seated'];

function positive(pence: number | null | undefined): number | null {
  return typeof pence === 'number' && Number.isFinite(pence) && pence > 0 ? pence : null;
}

/** The app's badge tones as the server names them (`accent` is the server's `info`). */
function serverTone(tone: DepositBadgeTone | 'danger'): MoneyBadge['tone'] {
  return tone === 'accent' ? 'info' : tone;
}

/** The server's tone as a `Badge` tone (`info` is the app's `accent`). */
export function badgeTone(tone: MoneyBadge['tone']): DepositBadgeTone | 'danger' {
  return tone === 'info' ? 'accent' : tone;
}

/** A badge's words with its amount in the block's currency ("Deposit due £20.00"). */
export function moneyBadgeLabel(block: Pick<MoneyDisplayRow, 'badge' | 'currency'>): string | null {
  return block.badge ? fillMoney(block.badge, block.currency) || null : null;
}

/** Pence in the block's currency ("£12.50"), or null. */
export function formatBlockPence(block: Pick<MoneyDisplayRow, 'currency'>, pence: number | null | undefined): string | null {
  return formatPence(pence, block.currency);
}

/** What to call the money: "payment" when it is the whole price (web D1), else "deposit". */
export function moneyWordIsPayment(block: Pick<MoneyDisplayRow, 'word'>, fallback: () => boolean): boolean {
  return block.word != null ? block.word === 'payment' : fallback();
}

/* ---- The booking's own screen (full block) ---- */

function lineKind(key: string): MoneyLine['kind'] {
  if (key === 'service') return 'service';
  if (key.startsWith('addon-')) return 'addon';
  if (key.startsWith('line-')) return 'visit_line';
  if (key === 'total') return 'booking_total';
  if (key === 'visit-total') return 'visit_total';
  if (key === 'deposit') return 'paid_online';
  if (key === 'paid') return 'paid_so_far';
  return 'outstanding';
}

function toMoneyLine(row: PriceSummaryRow): MoneyLine {
  return {
    key: row.key,
    kind: lineKind(row.key),
    label: row.label,
    pence: row.pence,
    note: row.note ?? null,
    emphasis: row.emphasis === true,
    indent: row.indent === true,
  };
}

/** A line as `BookingPriceSummary` takes it. */
export function priceRowFromLine(line: MoneyLine): PriceSummaryRow {
  return {
    key: line.key,
    label: line.label,
    pence: line.pence,
    ...(line.note != null ? { note: line.note } : {}),
    ...(line.emphasis ? { emphasis: true } : {}),
    ...(line.indent ? { indent: true } : {}),
  };
}

/**
 * Today's app rules as a full block, for a payload without the server's. `cardHold`: the booking
 * shows a card hold's own pill, which speaks for the hold, so the deposit badge says nothing then
 * (a failed collection still shows).
 */
export function localBookingMoney(booking: BookingDetail, opts: { cardHold: boolean }): MoneyDisplay {
  const ds = booking.deposit_status ?? null;
  const amount = positive(booking.deposit_amount_pence);
  const full = bookingPaidInFull(booking);
  const owesNothing = DID_NOT_HAPPEN.includes(booking.status);
  const failed = showDepositFailedPill(booking) && depositPillAppliesToStatus(booking.status);
  const deposit = opts.cardHold ? null : depositBadge(booking);
  const balance = booking.balance_due_pence ?? null;
  const shownStatus = ds && ds !== 'Not Required' ? ds : null;
  const visit = booking.visit_payment ?? null;
  return {
    v: 1,
    currency: activeCurrency(),
    word: full ? 'payment' : 'deposit',
    paid_in_full: ds === 'Paid' && amount != null && full,
    owes_capture:
      (ds === 'Pending' || ds === 'Failed') && LIVE.includes(booking.status) && amount != null && !opts.cardHold,
    deposit_failed: ds === 'Failed',
    owes_nothing: owesNothing,
    card_state: booking.card_hold?.card_state ?? null,
    badge: failed
      ? { text: 'Deposit failed', pence: null, tone: 'danger' }
      : deposit
        ? { text: deposit.label, pence: null, tone: serverTone(deposit.tone) }
        : null,
    total_pence: resolveBookingTotalPence(booking),
    visit_total_pence: visit && visit.booking_count > 1 ? visit.total_pence : null,
    paid_pence: booking.amount_paid_pence ?? 0,
    online_paid_pence: ds === 'Paid' ? amount : null,
    balance_due_pence: owesNothing ? 0 : balance,
    header:
      !owesNothing && balance != null && balance > 0
        ? { text: '{amount} due', pence: balance }
        : { text: shownStatus ?? '', pence: null },
    lines: buildPriceSummary(booking).map(toMoneyLine),
  };
}

/** The booking screen's money: the server's full block, else {@link localBookingMoney}. */
export function bookingMoney(booking: BookingDetail, opts: { cardHold: boolean }): MoneyBlock<MoneyDisplay> {
  return moneyFrom<MoneyDisplay>(booking, () => localBookingMoney(booking, opts), isMoneyDisplay);
}

/** The payments header's fact, filled ("£25.00 due", "Paid in full"); null when it has none. */
export function moneyHeaderLabel(block: Pick<MoneyDisplay, 'header' | 'currency'>): string | null {
  return fillMoney(block.header, block.currency) || null;
}

/** The booking's total as the visit summary shows it: the visit's for a multi-service visit. */
export function moneyTotalPence(block: Pick<MoneyDisplay, 'total_pence' | 'visit_total_pence'>, isVisit: boolean): number | null {
  return isVisit ? block.visit_total_pence : block.total_pence;
}

/* ---- List rows (row block) ---- */

/**
 * Today's list-row pill as a row block, for a row without the server's: the deposit status beside
 * its amount ("£20.00 · Paid"), "Deposit due" or "Deposit failed" ("Payment" for a full payment),
 * nothing for a card hold (its own pill) or for owed money on a cancelled or no-show booking.
 */
export function localRowMoney(row: BookingListRow): MoneyDisplayRow {
  const ds = row.deposit_status ?? null;
  const amount = positive(row.deposit_amount_pence);
  const cardState = cardStateFromRow(row);
  const offBooking = DID_NOT_HAPPEN.includes(row.status ?? '');
  const word = depositPillWord(row);
  const hidden = ds == null || ['N/A', 'Not Required', 'None', ''].includes(ds);
  const owingOnDeadRow = (ds === 'Pending' || ds === 'Failed') && offBooking;
  let badge: MoneyBadge | null = null;
  if (!cardState) {
    if (showDepositFailedPill(row) && depositPillAppliesToStatus(row.status)) {
      badge = { text: `${word} failed`, pence: null, tone: 'danger' };
    } else if (showDepositPendingPill(row) && !offBooking) {
      badge = { text: `${word} due`, pence: null, tone: 'warning' };
    } else if (!hidden && !owingOnDeadRow) {
      // `hidden` rules out a null status here.
      const status = ds as string;
      badge =
        row.deposit_amount_pence != null
          ? { text: `{amount} · ${status}`, pence: row.deposit_amount_pence, tone: 'neutral' }
          : { text: status, pence: null, tone: 'neutral' };
    }
  }
  return {
    v: 1,
    currency: activeCurrency(),
    word: amount != null ? (word === 'Payment' ? 'payment' : 'deposit') : null,
    paid_in_full: ds === 'Paid' && amount != null && word === 'Payment',
    owes_capture: (ds === 'Pending' || ds === 'Failed') && LIVE.includes(row.status) && amount != null && !cardState,
    deposit_failed: ds === 'Failed',
    owes_nothing: offBooking,
    card_state: cardState,
    badge,
  };
}

/** A list row's money: the server's row block, else {@link localRowMoney}. */
export function rowMoney(row: BookingListRow): MoneyBlock<MoneyDisplayRow> {
  return moneyFrom<MoneyDisplayRow>(row, () => localRowMoney(row));
}

/**
 * The fields `rowCardPill` reads, from the server's block when the row has one (its `card_state`,
 * null meaning no card hold), else the row itself (which falls back to its deposit status).
 */
export function cardRowFrom<R extends { card_state?: unknown; deposit_status?: string | null; money_display?: unknown }>(
  row: R,
): { card_state?: unknown; deposit_status?: string | null } {
  return isMoneyDisplayRow(row.money_display)
    ? { card_state: row.money_display.card_state, deposit_status: row.deposit_status }
    : row;
}
