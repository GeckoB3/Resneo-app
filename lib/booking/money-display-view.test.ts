import {
  bookingMoney,
  cardRowFrom,
  isMoneyDisplay,
  isMoneyDisplayRow,
  localBookingMoney,
  localRowMoney,
  moneyBadgeLabel,
  moneyFrom,
  moneyHeaderLabel,
  moneyTotalPence,
  moneyWordIsPayment,
  priceRowFromLine,
  rowMoney,
} from '@/lib/booking/money-display-view';
import { setActiveVenueCurrency } from '@/lib/format';
import { buildPriceSummary } from '@/lib/payments/payment-display';
import type { BookingDetail, MoneyDisplay } from '@/types/booking-detail';
import type { BookingListRow, MoneyDisplayRow } from '@/types/booking-list';

/** The server's money block (web codebase health plan §2.2), and today's rules for older servers. */
const detail = (over: Partial<BookingDetail> = {}): BookingDetail =>
  ({
    id: 'bk-1',
    status: 'Booked',
    booking_date: '2026-12-10',
    booking_time: '10:00',
    party_size: 1,
    guest_id: 'g-1',
    guest: null,
    ...over,
  }) as BookingDetail;

const row = (over: Partial<BookingListRow> = {}): BookingListRow => ({
  id: 'bk-1',
  booking_date: '2026-12-10',
  booking_time: '10:00',
  party_size: 1,
  status: 'Booked',
  guest_name: 'Ana',
  deposit_status: null,
  ...over,
});

const rowBlock = (over: Partial<MoneyDisplayRow> = {}): MoneyDisplayRow => ({
  v: 1,
  currency: 'EUR',
  word: 'deposit',
  paid_in_full: false,
  owes_capture: true,
  deposit_failed: false,
  owes_nothing: false,
  card_state: null,
  badge: { text: 'Deposit due {amount}', pence: 2000, tone: 'warning' },
  ...over,
});

const fullBlock = (over: Partial<MoneyDisplay> = {}): MoneyDisplay => ({
  ...rowBlock(),
  total_pence: 5000,
  visit_total_pence: null,
  paid_pence: 0,
  online_paid_pence: null,
  balance_due_pence: 5000,
  header: { text: '{amount} due', pence: 5000 },
  lines: [
    { key: 'service', kind: 'service', label: 'Cut', pence: 5000, note: null, emphasis: false, indent: false },
    { key: 'balance', kind: 'outstanding', label: 'Outstanding', pence: 5000, note: null, emphasis: true, indent: false },
  ],
  ...over,
});

afterEach(() => setActiveVenueCurrency(null));

describe('moneyFrom', () => {
  it("uses the server's block when it is version 1", () => {
    const local = jest.fn(() => rowBlock({ currency: 'GBP' }));
    const out = moneyFrom({ money_display: rowBlock() }, local);
    expect(out.fromServer).toBe(true);
    expect(out.currency).toBe('EUR');
    expect(local).not.toHaveBeenCalled();
  });

  it('works it out here without a block, or with one this build cannot read', () => {
    expect(moneyFrom({}, () => rowBlock({ currency: 'GBP' })).fromServer).toBe(false);
    expect(moneyFrom({ money_display: null }, () => rowBlock()).fromServer).toBe(false);
    expect(moneyFrom({ money_display: { ...rowBlock(), v: 2 } }, () => rowBlock({ currency: 'GBP' })).currency).toBe('GBP');
  });

  it('takes a full block only when it has its lines (a row block never stands in)', () => {
    expect(isMoneyDisplayRow(rowBlock())).toBe(true);
    expect(isMoneyDisplay(rowBlock())).toBe(false);
    expect(isMoneyDisplay(fullBlock())).toBe(true);
    const b = detail({ money_display: rowBlock() as MoneyDisplay });
    expect(bookingMoney(b, { cardHold: false }).fromServer).toBe(false);
  });
});

describe('the booking screen (full block)', () => {
  it("shows the server's words, lines and header in the booking's currency", () => {
    const money = bookingMoney(detail({ money_display: fullBlock() }), { cardHold: false });
    expect(money.fromServer).toBe(true);
    expect(moneyBadgeLabel(money)).toBe('Deposit due €20.00');
    expect(moneyHeaderLabel(money)).toBe('€50.00 due');
    expect(money.lines.map(priceRowFromLine)).toEqual([
      { key: 'service', label: 'Cut', pence: 5000 },
      { key: 'balance', label: 'Outstanding', pence: 5000, emphasis: true },
    ]);
    expect(moneyWordIsPayment(money, () => true)).toBe(false);
    expect(moneyWordIsPayment({ ...money, word: null }, () => true)).toBe(true);
  });

  it("keeps today's words without a block", () => {
    const b = detail({
      deposit_status: 'Pending',
      deposit_amount_pence: 2000,
      service_variant_name: 'Cut',
      service_variant_price_pence: 5000,
      balance_due_pence: 5000,
    });
    const money = bookingMoney(b, { cardHold: false });
    expect(money.fromServer).toBe(false);
    expect(money.currency).toBe('GBP');
    expect(moneyBadgeLabel(money)).toBe('Deposit due £20.00');
    expect(moneyHeaderLabel(money)).toBe('£50.00 due');
    expect(money.lines.map(priceRowFromLine)).toEqual(buildPriceSummary(b));
    expect(moneyTotalPence(money, false)).toBe(5000);
  });

  it("names the raw deposit status in the header, as today, when nothing is due", () => {
    const money = localBookingMoney(detail({ deposit_status: 'Paid', deposit_amount_pence: 2000, balance_due_pence: 0 }), {
      cardHold: false,
    });
    expect(moneyHeaderLabel(money)).toBe('Paid');
    expect(moneyHeaderLabel(localBookingMoney(detail({ deposit_status: 'Not Required' }), { cardHold: false }))).toBeNull();
  });

  it('a cancelled booking owes nothing, whatever the balance column says', () => {
    const money = localBookingMoney(
      detail({ status: 'Cancelled', deposit_status: 'Pending', deposit_amount_pence: 2000, balance_due_pence: 2500 }),
      { cardHold: false },
    );
    expect(moneyHeaderLabel(money)).toBe('Pending');
    expect(money.balance_due_pence).toBe(0);
    expect(money.badge).toBeNull();
  });

  it('a card hold speaks for itself; a failed collection still shows', () => {
    const held = detail({ deposit_status: 'Card Held' });
    expect(localBookingMoney(held, { cardHold: true }).badge).toBeNull();
    expect(localBookingMoney(held, { cardHold: false }).badge).toEqual({ text: 'Card held', pence: null, tone: 'info' });
    const failed = localBookingMoney(detail({ deposit_status: 'Failed' }), { cardHold: true });
    expect(failed.badge).toEqual({ text: 'Deposit failed', pence: null, tone: 'danger' });
  });

  it("follows the signed-in business's currency without a block, as formatPence does", () => {
    setActiveVenueCurrency('EUR');
    const money = bookingMoney(detail({ balance_due_pence: 1500 }), { cardHold: false });
    expect(moneyHeaderLabel(money)).toBe('€15.00 due');
  });

  it("the visit summary's total is the visit's for a multi-service visit", () => {
    const money = fullBlock({ total_pence: 3000, visit_total_pence: 8000 });
    expect(moneyTotalPence(money, true)).toBe(8000);
    expect(moneyTotalPence(money, false)).toBe(3000);
  });
});

describe('list rows (row block)', () => {
  it("shows the server's badge in the row's currency, words not the raw status", () => {
    const money = rowMoney(row({ deposit_status: 'Paid', deposit_amount_pence: 2000, money_display: rowBlock({ badge: { text: '{amount} paid', pence: 2000, tone: 'success' } }) }));
    expect(money.fromServer).toBe(true);
    expect(moneyBadgeLabel(money)).toBe('€20.00 paid');
  });

  it("keeps today's pill without a block", () => {
    expect(moneyBadgeLabel(localRowMoney(row({ deposit_status: 'Paid', deposit_amount_pence: 2000 })))).toBe('£20.00 · Paid');
    expect(moneyBadgeLabel(localRowMoney(row({ deposit_status: 'Paid' })))).toBe('Paid');
    expect(localRowMoney(row({ deposit_status: 'Pending', deposit_amount_pence: 2000 })).badge).toEqual({
      text: 'Deposit due',
      pence: null,
      tone: 'warning',
    });
    expect(localRowMoney(row({ deposit_status: 'Pending', deposit_amount_pence: 2000, deposit_word: 'payment' })).badge?.text).toBe(
      'Payment due',
    );
    expect(localRowMoney(row({ deposit_status: 'Failed' })).badge).toEqual({ text: 'Deposit failed', pence: null, tone: 'danger' });
    expect(localRowMoney(row({ deposit_status: 'Not Required' })).badge).toBeNull();
    // Owed money on a booking that will not happen says nothing.
    expect(localRowMoney(row({ status: 'Cancelled', deposit_status: 'Pending', deposit_amount_pence: 2000 })).badge).toBeNull();
    // A card hold has its own pill.
    const held = localRowMoney(row({ deposit_status: 'Card Held' }));
    expect(held.card_state).toBe('protected');
    expect(held.badge).toBeNull();
  });

  it("reads the card state from the server's block, null meaning no card hold", () => {
    expect(cardRowFrom({ deposit_status: 'Card Held', money_display: rowBlock({ card_state: null }) })).toEqual({
      card_state: null,
      deposit_status: 'Card Held',
    });
    expect(cardRowFrom({ deposit_status: 'Card Held', money_display: rowBlock({ card_state: 'waiting' }) }).card_state).toBe('waiting');
    const plain = { deposit_status: 'Card Held' };
    expect(cardRowFrom(plain)).toBe(plain);
  });
});
