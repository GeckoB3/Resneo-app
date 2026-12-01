/**
 * Release checklist (live round, 27 Nov 2026): on a long Review step, Create booking sat below
 * the fold, under every line, charge and card control. It is now pinned under the scrolling
 * summary, with any error from creating the booking just above it.
 */
import { render, screen, within } from '@testing-library/react-native';

import type { AppointmentSlot } from '@/types/appointment-availability';
import type { AppointmentServiceOption } from '@/types/appointment-catalog';

const mockCreate = jest.fn();
const mockFind = jest.fn();
jest.mock('@/lib/queries/useCreateBooking', () => ({
  useCreateBooking: () => ({ mutate: mockCreate, isPending: false }),
}));
jest.mock('@/lib/queries/useCreateMultiServiceBooking', () => ({
  useCreateMultiServiceBooking: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/lib/booking/find-just-created-booking', () => ({
  ...jest.requireActual('@/lib/booking/find-just-created-booking'),
  findJustCreatedBooking: (...args: unknown[]) => mockFind(...args),
}));
jest.mock('@/lib/haptics', () => ({
  hapticSuccess: jest.fn(),
  hapticWarning: jest.fn(),
  hapticTap: jest.fn(),
  hapticSelect: jest.fn(),
}));

import { BookingFlowConfirm } from '@/components/booking-wizard/BookingFlowPrimitives';
import { ConfirmStep } from '@/components/booking-wizard/ConfirmStep';

const service: AppointmentServiceOption = {
  serviceId: 'svc-1',
  serviceName: 'Cut',
  durationMinutes: 30,
  pricePence: 2500,
  depositPence: null,
  paymentRequirement: 'none',
  practitionerId: 'prac-1',
  practitionerName: 'Pat',
  addonGroups: [],
  variants: [],
};

const slot: AppointmentSlot = {
  practitioner_id: 'prac-1',
  practitioner_name: 'Pat',
  service_id: 'svc-1',
  service_name: 'Cut',
  start_time: '10:00',
  duration_minutes: 30,
  price_pence: 2500,
};


describe('ConfirmStep: Create booking stays on screen', () => {
  it('pins Create booking below the scrolling summary', async () => {
    await render(
      <ConfirmStep
        service={service}
        date="2026-10-01"
        slot={slot}
        guest={{ first_name: 'Jo', last_name: 'Bloggs', email: 'jo@example.com', phone: '07700 900123' }}
        source="phone"
        onSuccess={jest.fn()}
      />,
    );
    expect(screen.getByText('Create booking')).toBeTruthy();
    const scroll = screen.getByTestId('review-scroll');
    expect(within(scroll).getByText('Review & confirm')).toBeTruthy();
    expect(within(scroll).queryByText('Create booking')).toBeNull();
  });

  it('pins Create booking on the class, event and resource review too', async () => {
    await render(
      <BookingFlowConfirm
        headerTitle="Yoga"
        rows={[{ label: 'Date', value: 'Thu 1 Oct' }]}
        buildPayload={() => ({}) as never}
        guestName="Jo Bloggs"
        successTitle="Booked"
        successSubtitle="Jo is booked in."
        onCreated={jest.fn()}
      />,
    );
    expect(screen.getByText('Create booking')).toBeTruthy();
    const scroll = screen.getByTestId('review-scroll');
    expect(within(scroll).getByText('Review & confirm')).toBeTruthy();
    expect(within(scroll).queryByText('Create booking')).toBeNull();
  });
});
