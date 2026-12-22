/**
 * The client and Create on one screen (UX audit AD-2): Create checks the client's details first and
 * says where to look, typing does not price the booking at every key, and Done ends it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { BookingFormShellProvider } from '@/components/booking-wizard/booking-form-shell';
import { ConfirmStep } from '@/components/booking-wizard/ConfirmStep';
import type { MultiServiceSegment } from '@/lib/booking/multi-service-chain';
import type { AppointmentSlot } from '@/types/appointment-availability';
import type { AppointmentServiceOption } from '@/types/appointment-catalog';

const mockCreate = jest.fn();
let mockCreating = false;
const mockCreateVisit = jest.fn();
const mockQuoted = jest.fn();
jest.mock('@/lib/queries/useCreateBooking', () => ({ useCreateBooking: () => ({ mutate: mockCreate, isPending: mockCreating }) }));
jest.mock('@/lib/queries/useCreateMultiServiceBooking', () => ({
  useCreateMultiServiceBooking: () => ({ mutate: mockCreateVisit, isPending: false }),
}));
jest.mock('@/lib/queries/useBookingQuote', () => ({
  useBookingQuote: (request: { client?: unknown } | null) => {
    mockQuoted(request?.client);
    return { quote: null };
  },
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));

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
const jo = { first_name: 'Jo', last_name: 'Bloggs', email: 'jo@example.com', phone: '' };

let setEmail: (email: string) => void = () => {};
type ScreenProps = { validate: () => boolean; surname?: string; visit?: MultiServiceSegment[] | null };
function Screen({ validate, surname = jo.last_name, visit = null }: ScreenProps) {
  const [guest, setGuest] = useState({ ...jo, last_name: surname });
  useEffect(() => {
    setEmail = (email) => setGuest((prev) => ({ ...prev, email }));
  }, []);
  return (
    <ConfirmStep
      service={service}
      date="2026-10-01"
      slot={slot}
      guest={guest}
      source="phone"
      multiServiceSegments={visit}
      onSuccess={jest.fn()}
      clientForm={<Text>CLIENT FORM</Text>}
      validateClient={validate}
      belowSummary={<Text>BELOW</Text>}
    />
  );
}
const press = (label: string) =>
  act(async () => {
    fireEvent.press(screen.getByText(label));
  });

beforeEach(() => {
  mockCreate.mockReset();
  mockQuoted.mockReset();
});

it('shows the form with the service, not the client a second time', async () => {
  await render(<Screen validate={() => true} />);
  expect(screen.getByText('CLIENT FORM')).toBeTruthy();
  expect(screen.getByText('BELOW')).toBeTruthy();
  expect(screen.getByText('Cut')).toBeTruthy();
  expect(screen.queryByText('Jo Bloggs')).toBeNull();
});

it('holds Create until the details can be used, and says so until they change', async () => {
  let ok = false;
  await render(<Screen validate={() => ok} />);
  await press('Create booking');
  expect(mockCreate).not.toHaveBeenCalled();
  expect(screen.getByText('Check the client’s details above, then try again.')).toBeTruthy();
  ok = true;
  await act(async () => setEmail('jo@example.org'));
  expect(screen.queryByText('Check the client’s details above, then try again.')).toBeNull();
  await press('Create booking');
  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(mockCreate.mock.calls[0]![0]).toMatchObject({ email: 'jo@example.org', first_name: 'Jo' });
});

it('prices the booking once typing has stopped, not at every key', async () => {
  jest.useFakeTimers();
  try {
    await render(<Screen validate={() => true} />);
    for (const email of ['k', 'ka', 'kay@example.com']) await act(async () => setEmail(email));
    expect(JSON.stringify(mockQuoted.mock.calls)).not.toContain('"ka"');
    expect(mockQuoted.mock.calls.at(-1)![0]).toMatchObject({ email: 'jo@example.com' });
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    expect(mockQuoted.mock.calls.at(-1)![0]).toMatchObject({ email: 'kay@example.com' });
  } finally {
    jest.useRealTimers();
  }
});

it('tells the screen while the booking is on its way, so nothing leaves the page', async () => {
  const setCreating = jest.fn();
  const shell = { report: jest.fn(), setMade: jest.fn(), creating: false, setCreating, close: null };
  const page = (
    <BookingFormShellProvider value={shell}>
      <Screen validate={() => true} />
    </BookingFormShellProvider>
  );
  mockCreating = true;
  const { unmount } = await render(page);
  mockCreating = false;
  expect(setCreating).toHaveBeenLastCalledWith(true);
  await unmount();
  expect(setCreating).toHaveBeenLastCalledWith(false);
});

it('creates a visit of several services for a client with no surname, as the server allows', async () => {
  const part = (startTime: string, serviceId: string): MultiServiceSegment => ({
    serviceId,
    serviceName: serviceId,
    practitionerId: 'prac-1',
    practitionerName: 'Pat',
    startTime,
    durationMinutes: 30,
    naturalDurationMinutes: 30,
    bufferMinutes: 0,
    pricePence: 2500,
    chargePence: null,
    chargeLabel: null,
  });
  await render(
    <Screen validate={() => true} surname="" visit={[part('10:00', 'svc-1'), part('10:30', 'svc-2')]} />,
  );
  await press('Create visit');
  expect(mockCreateVisit).toHaveBeenCalledTimes(1);
  expect(mockCreateVisit.mock.calls[0]![0]).toMatchObject({ first_name: 'Jo', last_name: '' });
});

it('ends with Done, which closes the form', async () => {
  const close = jest.fn();
  mockCreate.mockImplementation((_, { onSuccess }: { onSuccess: (r: unknown) => void }) => onSuccess({ booking_id: 'bk-1' }));
  await render(
    <BookingFormShellProvider value={{ report: jest.fn(), setMade: jest.fn(), creating: false, setCreating: jest.fn(), close }}>
      <Screen validate={() => true} />
    </BookingFormShellProvider>,
  );
  await press('Create booking');
  await press('Done');
  expect(close).toHaveBeenCalledTimes(1);
});
