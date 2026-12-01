/**
 * BookingRow deposit-pill render test (Domain 03).
 *
 * Web parity: the trailing deposit pill shows the amount alongside the status
 * ("£20.00 · Paid") when a `deposit_amount_pence` is known, falling back to the
 * bare status otherwise. A Pending + positive amount still shows the dedicated
 * "Deposit due" affordance instead.
 *
 * BookingRow's only context is `useTheme()` (reads `useColorScheme`, no
 * provider), so no wrapper is needed — mirrors StatusPill.test.tsx. RNTL 14's
 * `render()` is async, so each case awaits it.
 */
import { render, screen } from '@testing-library/react-native';

import { BookingRow } from '@/components/bookings/BookingRow';
import { formatPence } from '@/lib/format';
import type { BookingListRow } from '@/types/booking-list';

function bk(overrides: Partial<BookingListRow> & { id: string }): BookingListRow {
  return {
    booking_date: '2026-06-18',
    booking_time: '09:00',
    party_size: 1,
    status: 'Booked',
    guest_name: 'Ada Lovelace',
    deposit_status: null,
    ...overrides,
  };
}

describe('BookingRow deposit pill', () => {
  it('shows the deposit amount with the status when an amount is present', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'a', status: 'Booked', deposit_status: 'Paid', deposit_amount_pence: 2000 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    const amount = formatPence(2000)!; // "£20.00"
    expect(screen.getByText(`${amount} · Paid`)).toBeTruthy();
  });

  it('falls back to the bare status when there is no amount', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'b', status: 'Booked', deposit_status: 'Refunded', deposit_amount_pence: null })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Refunded')).toBeTruthy();
  });

  it('shows the "Deposit due" affordance for a Pending positive deposit (not the amount pill)', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'c', status: 'Booked', deposit_status: 'Pending', deposit_amount_pence: 1500 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Deposit due')).toBeTruthy();
    // The amount-with-status pill is suppressed in the Pending-due branch.
    const amount = formatPence(1500)!;
    expect(screen.queryByText(`${amount} · Pending`)).toBeNull();
  });

  it('says "Payment due" on a pay-in-full booking, as its detail does (live round 27 Nov 2026)', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'p', status: 'Pending', deposit_status: 'Pending', deposit_amount_pence: 3500, deposit_word: 'payment' })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Payment due')).toBeTruthy();
    expect(screen.getByLabelText('Payment due')).toBeTruthy();
    expect(screen.queryByText('Deposit due')).toBeNull();
  });

  it('shows "Deposit failed" and outranks the due pill', async () => {
    // R13-2: a booking whose payment bounced used to look identical in this
    // list to one with no deposit at all.
    await render(
      <BookingRow
        booking={bk({ id: 'e', status: 'Pending', deposit_status: 'Failed', deposit_amount_pence: 2000 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Deposit failed')).toBeTruthy();
    expect(screen.queryByText('Deposit due')).toBeNull();
  });

  it('shows "Deposit failed" on a card-hold row that carries no amount', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'f', status: 'Booked', deposit_status: 'Failed', deposit_amount_pence: null })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Deposit failed')).toBeTruthy();
  });

  it('drops the failed pill once the booking is cancelled', async () => {
    // Cancelled rows keep stale deposit columns; nobody owes this money.
    await render(
      <BookingRow
        booking={bk({ id: 'g', status: 'Cancelled', deposit_status: 'Failed', deposit_amount_pence: 2000 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.queryByText('Deposit failed')).toBeNull();
  });

  it('renders no deposit text for hidden statuses like "Not Required"', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'd', status: 'Booked', deposit_status: 'Not Required', deposit_amount_pence: null })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.queryByText('Not Required')).toBeNull();
  });
});

describe('BookingRow party size', () => {
  it('counts people on an appointment, never "guest" (client rename, 2026-11-22)', async () => {
    await render(
      <BookingRow booking={bk({ id: 'p1', party_size: 2, service_variant_name: 'Cut' })} isAppointment onPress={() => {}} />,
    );
    expect(screen.getByText(/2 people/)).toBeTruthy();
    expect(screen.queryByText(/guest/)).toBeNull();
  });

  it('says nothing about size for a one-person appointment, as the web list does', async () => {
    await render(
      <BookingRow booking={bk({ id: 'p2', party_size: 1, service_variant_name: 'Cut' })} isAppointment onPress={() => {}} />,
    );
    expect(screen.getByText('Cut')).toBeTruthy();
    expect(screen.queryByText(/person|guest/)).toBeNull();
  });
});

describe('BookingRow deposit pill on a cancelled booking (release checklist, 27 Nov 2026)', () => {
  it('shows no "Deposit due" and no pending amount on a cancelled row: nothing is owed', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'x', status: 'Cancelled', deposit_status: 'Pending', deposit_amount_pence: 1500 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.queryByText('Deposit due')).toBeNull();
    expect(screen.queryByText(`${formatPence(1500)!} · Pending`)).toBeNull();
  });

  it('shows no "Deposit due" on a no-show row either', async () => {
    await render(
      <BookingRow
        booking={bk({ id: 'y', status: 'No-Show', deposit_status: 'Pending', deposit_amount_pence: 1500 })}
        isAppointment
        onPress={() => {}}
      />,
    );
    expect(screen.queryByText('Deposit due')).toBeNull();
  });
});
