/**
 * QA-8 X-F16, app parity: the close-business sheet shows the bookings still to come, as the web's
 * Close business section does, and what happens to them when the business closes.
 */
import { render, screen } from '@testing-library/react-native';

import { UpcomingClosureBookingsNotice } from '@/components/manage/UpcomingClosureBookingsNotice';

const upcoming = {
  count: 3,
  more: false,
  first: [
    { id: 'b1', booking_date: '2026-12-12', booking_time: '10:00', client_name: 'Ada Lovelace', service_name: 'Cut' },
    { id: 'b2', booking_date: '2026-12-13', booking_time: null, client_name: 'Bea Smith', service_name: null },
  ],
};

describe('UpcomingClosureBookingsNotice', () => {
  it('lists the first bookings, how many more, and asks to cancel them before the closing date', async () => {
    await render(<UpcomingClosureBookingsNotice upcoming={upcoming} closingDate="2026-12-20" />);
    expect(screen.getByText('You have 3 upcoming bookings')).toBeTruthy();
    expect(
      screen.getByText(
        "Before 20 December 2026, please cancel the bookings you won't be open for, so your clients hear it from you first.",
      ),
    ).toBeTruthy();
    expect(screen.getByText('Sat 12 Dec, 10:00 · Ada Lovelace · Cut')).toBeTruthy();
    expect(screen.getByText('Sun 13 Dec · Bea Smith')).toBeTruthy();
    expect(screen.getByText('And 1 more.')).toBeTruthy();
    expect(screen.getByText(/ResNeo cancels any booking still left/)).toBeTruthy();
  });

  it('shows nothing when no bookings are to come', async () => {
    await render(<UpcomingClosureBookingsNotice upcoming={{ count: 0, more: false, first: [] }} closingDate={null} />);
    expect(screen.queryByText(/upcoming booking/)).toBeNull();
  });
});
