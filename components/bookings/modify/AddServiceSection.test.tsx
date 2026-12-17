/**
 * "Add a service" in Modify (web add-service plan): this business's services and, in a collective,
 * the other businesses', checked with a dry run before the save, saved on its own.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/ui/TimePickerField', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { TimePickerField: ({ value }: { value: number }) => React.createElement(Text, null, `time ${value}`) };
});

const mockOwn = jest.fn();
const mockPartner = jest.fn();
const mockNotify = jest.fn();
let mockContext: unknown = undefined;
jest.mock('@/lib/queries/useAddService', () => ({
  useAddServiceContext: () => ({ data: mockContext, isLoading: false, error: null }),
  useAddServiceMutations: () => ({
    own: { mutateAsync: mockOwn },
    partner: { mutateAsync: mockPartner },
    notify: { mutateAsync: mockNotify },
  }),
}));

import { AddServiceSection } from '@/components/bookings/modify/AddServiceSection';

const CONTEXT = {
  booking_id: 'b1',
  group_booking_id: null,
  linked_visit_id: null,
  booking_updated_at: '2026-12-17T10:00:00Z',
  booking_status: 'Booked',
  client_arrived: false,
  part: [
    { id: 'b1', service_id: 'cut', service_variant_id: null, calendar_id: 'sophie', name: 'Haircut', booking_date: '2026-12-18', booking_time: '10:00', booking_end_time: '10:30', updated_at: '2026-12-17T10:00:00Z' },
  ],
  collective_id: 'c1',
  suggested_start: '10:30',
  venues: [
    {
      venue_id: 'light3',
      venue_label: 'Jenny at Aura',
      services: [
        { offering_id: 'off-blow', name: 'Blow Dry', calendars: [{ calendar_id: 'jenny', name: 'Jenny', duration_minutes: 30, price_pence: 2500, variants: [], staff_note: null }] },
      ],
    },
  ],
};

const own = [{ id: 'blow', name: 'Blow Dry', duration_minutes: 30 }];
const offeredBy = new Map([['blow', new Set(['sophie'])]]);
const people = [{ id: 'sophie', name: 'Sophie' }];

async function renderSection(mode: 'single' | 'visit' = 'single', onAdded = jest.fn()) {
  await render(
    <AddServiceSection bookingId="b1" mode={mode} ownServices={own} offeredBy={offeredBy} practitioners={people} currency="GBP" onAdded={onAdded} />,
  );
  return onAdded;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockOwn.mockReset();
  mockPartner.mockReset();
  mockNotify.mockReset();
  mockContext = CONTEXT;
});
afterEach(() => jest.useRealTimers());

it('adds this business\'s service after the visit\'s last one, checked first, and tells the client', async () => {
  mockOwn.mockImplementation(async (body: { dry_run: boolean }) => ({
    ok: true,
    services: [
      { id: 'b1', kind: 'keep', name: 'Haircut', booking_time: '10:00:00', booking_end_time: '10:30:00', calendar_id: 'sophie' },
      ...(body.dry_run ? [{ id: null, kind: 'add', name: 'Blow Dry', booking_time: '10:30:00', booking_end_time: '11:00:00', calendar_id: 'sophie' }] : []),
    ],
  }));
  mockNotify.mockResolvedValue({});
  const onAdded = await renderSection();
  await fireEvent.press(screen.getByLabelText('Add a service'));
  await fireEvent.press(screen.getByText('Blow Dry (30 min)'));
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
  await waitFor(() => expect(screen.getByText(/Blow Dry, 10:30 to 11:00 with Sophie/)).toBeTruthy());
  const dry = mockOwn.mock.calls[0]![0];
  expect(dry).toMatchObject({ dry_run: true, known_booking_ids: ['b1'], expected_versions: { b1: '2026-12-17T10:00:00Z' } });
  expect(dry.services).toEqual([
    { booking_id: 'b1', service_id: 'cut', service_variant_id: null, calendar_id: 'sophie' },
    { service_id: 'blow', service_variant_id: null, calendar_id: 'sophie' },
  ]);
  await fireEvent.press(screen.getByLabelText('Add service'));
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith('Service added. The client has been told.'));
  expect(mockOwn.mock.calls.at(-1)![0]).toMatchObject({ dry_run: false });
  expect(mockNotify).toHaveBeenCalled();
});

it('adds a service at another business of the collective with a start time', async () => {
  mockPartner.mockResolvedValue({ ok: true, service_name: 'Blow Dry', start_time: '10:30', end_time: '11:00', calendar_name: 'Jenny', venue_name: 'Aura Hair Studio', outside_hours: false, visit_overlaps: [], guest_notified: true });
  const onAdded = await renderSection();
  await fireEvent.press(screen.getByLabelText('Add a service'));
  await fireEvent.press(screen.getByText('Jenny at Aura'));
  await fireEvent.press(screen.getByText('Blow Dry (30 min, £25.00)'));
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
  await waitFor(() => expect(screen.getByText(/Blow Dry, 10:30 to 11:00 with Jenny \(Jenny at Aura\)/)).toBeTruthy());
  expect(mockPartner.mock.calls[0]![0]).toMatchObject({
    offering_id: 'off-blow',
    calendar_id: 'jenny',
    booking_date: '2026-12-18',
    booking_time: '10:30',
    dry_run: true,
    expected_updated_at: '2026-12-17T10:00:00Z',
  });
  await fireEvent.press(screen.getByLabelText('Add service'));
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith('Service added. The client has been told.'));
  expect(mockPartner.mock.calls.at(-1)![0]).toMatchObject({ dry_run: false, notify_client: true });
});

it('starts with "tell the client" off when the client is already in (A2)', async () => {
  mockContext = { ...CONTEXT, client_arrived: true };
  await renderSection();
  await fireEvent.press(screen.getByLabelText('Add a service'));
  await fireEvent.press(screen.getByText('Blow Dry (30 min)'));
  expect(screen.getByLabelText('Tell the client about the new service').props.value).toBe(false);
});

it('on a visit, offers only the other businesses', async () => {
  await renderSection('visit');
  await fireEvent.press(screen.getByLabelText('Add a service at another business'));
  expect(screen.queryByText('Blow Dry (30 min)')).toBeNull();
  expect(screen.getByText('Blow Dry (30 min, £25.00)')).toBeTruthy();
});
