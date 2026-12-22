/** The "Client" row of the booked screen, when a walk-in left no name (phone test, 22 Dec 2026). */
import { render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/booking-wizard/booking-form-shell', () => ({ useBookingMade: () => {}, useCloseBookingForm: () => jest.fn() }));

import { BookingConfirmationView } from '@/components/booking-wizard/BookingConfirmationView';
import type { BookingConfirmation } from '@/components/booking-wizard/useConfirmCreate';

const booked = (over: Partial<BookingConfirmation>) =>
  ({
    booking_id: 'b1',
    guest_name: '',
    service_name: 'Cut',
    practitioner_name: 'Pat',
    date_label: 'Tuesday, 22 December 2026',
    time_label: '21:48',
    ...over,
  }) as BookingConfirmation;

describe('BookingConfirmationView client row', () => {
  it.each([
    [{ guest_name: 'Jo Bloggs' }, 'Jo Bloggs'],
    [{ guest_name: ' ', walk_in: true }, 'Walk-in'],
    [{ guest_name: '' }, 'No name given'],
  ])('%j reads "%s"', async (over, text) => {
    await render(<BookingConfirmationView confirmation={booked(over)} onViewBooking={jest.fn()} />);
    expect(screen.getByText(text)).toBeTruthy();
  });
});
