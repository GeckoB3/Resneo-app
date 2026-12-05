/**
 * The create bodies the confirm step sends (codebase health plan 5.4.5), pinned before
 * `buildPayload` and `buildMultiPayload` move out of `ConfirmStep.tsx`. Each case presses Create and
 * snapshots exactly what went to `useCreateBooking` or `useCreateMultiServiceBooking`. A changed
 * snapshot means the server now receives something else: read the diff.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { MultiServiceSegment } from '@/lib/booking/multi-service-chain';
import type { VisitBusinessPart } from '@/lib/booking/visit-plan';
import type { AppointmentSlot } from '@/types/appointment-availability';
import { ANY_AVAILABLE_PRACTITIONER_ID, type AppointmentServiceOption } from '@/types/appointment-catalog';

const mockCreate = jest.fn();
const mockCreateMulti = jest.fn();
jest.mock('@/lib/queries/useCreateBooking', () => ({
  useCreateBooking: () => ({ mutate: mockCreate, isPending: false }),
}));
jest.mock('@/lib/queries/useCreateMultiServiceBooking', () => ({
  useCreateMultiServiceBooking: () => ({ mutate: mockCreateMulti, isPending: false }),
}));
jest.mock('@/lib/queries/useBookingQuote', () => ({ useBookingQuote: () => ({ quote: null }) }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/lib/booking/find-just-created-booking', () => ({ findJustCreatedBooking: jest.fn() }));
jest.mock('@/lib/haptics', () => ({
  hapticSuccess: jest.fn(),
  hapticWarning: jest.fn(),
  hapticTap: jest.fn(),
  hapticSelect: jest.fn(),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@/components/booking-wizard/staff-card-request', () => {
  const actual = jest.requireActual('@/components/booking-wizard/staff-card-request');
  return {
    ...actual,
    useStaffCardLookup: () => ({ card: null, canTakeCards: null, addSavesWith: null, refresh: jest.fn() }),
  };
});
jest.mock('@/components/booking-wizard/StaffAddCardSheet', () => ({ StaffAddCardSheet: () => null }));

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
const depositService: AppointmentServiceOption = { ...service, depositPence: 1000, paymentRequirement: 'deposit' };
const holdService: AppointmentServiceOption = { ...service, depositPence: 1500, paymentRequirement: 'card_hold' };

const slot: AppointmentSlot = {
  practitioner_id: 'prac-1',
  practitioner_name: 'Pat',
  service_id: 'svc-1',
  service_name: 'Cut',
  start_time: '10:00:00',
  duration_minutes: 30,
  price_pence: 2500,
};

const guest = { first_name: ' Jo ', last_name: 'Bloggs', email: 'jo@example.com ', phone: '07700 900123' };

const segments: MultiServiceSegment[] = [
  {
    serviceId: 'svc-cut',
    serviceName: 'Cut',
    practitionerId: 'p-steph',
    practitionerName: 'Steph',
    startTime: '10:00',
    durationMinutes: 30,
    naturalDurationMinutes: 30,
    bufferMinutes: 10,
    pricePence: 2500,
    chargePence: 1000,
    chargeLabel: 'deposit',
    venueId: 'v-studio',
  },
  {
    serviceId: 'svc-gel',
    serviceName: 'Gel Manicure',
    practitionerId: 'p-bea',
    practitionerName: 'Bea',
    startTime: '10:40',
    durationMinutes: 30,
    naturalDurationMinutes: 30,
    bufferMinutes: 0,
    pricePence: 3000,
    chargePence: 1500,
    chargeLabel: 'card_hold',
    venueId: 'v-nails',
  },
];
const plainSegments: MultiServiceSegment[] = segments.map((s) => ({
  ...s,
  chargePence: 0,
  chargeLabel: 'deposit',
  venueId: 'v-studio',
}));
const parts: VisitBusinessPart[] = [
  { venueId: 'v-studio', name: 'SV Studio', segmentIndexes: [0], depositPence: 1000, chargeLabel: 'deposit', holdPence: 0 },
  { venueId: 'v-nails', name: 'SV Nails', segmentIndexes: [1], depositPence: 0, chargeLabel: 'deposit', holdPence: 1500 },
];

type Props = Partial<Parameters<typeof ConfirmStep>[0]>;

async function sent(props: Props): Promise<unknown> {
  mockCreate.mockReset();
  mockCreateMulti.mockReset();
  await render(
    <ConfirmStep
      service={service}
      date="2099-06-10"
      slot={slot}
      guest={guest}
      source="phone"
      venueId="venue-1"
      onSuccess={jest.fn()}
      onChangeRequireDeposit={jest.fn()}
      {...props}
    />,
  );
  await act(async () => {
    fireEvent.press(screen.getByText(props.multiServiceSegments ? 'Create visit' : 'Create booking'));
  });
  const calls = [...mockCreate.mock.calls, ...mockCreateMulti.mock.calls];
  expect(calls).toHaveLength(1);
  return { route: mockCreate.mock.calls.length ? 'single' : 'multi', body: calls[0]![0] };
}

const CASES: Record<string, Props> = {
  'single, plain': {},
  'single, option, add-ons, own length and a comment': {
    variant: { id: 'var-1', name: 'Long', price_pence: 3000, duration_minutes: 45, deposit_pence: null } as Props['variant'],
    addons: [
      { id: 'add-1', name: 'Toner', additional_price_pence: 500, additional_duration_minutes: 10 },
    ] as Props['addons'],
    durationOverride: 50,
    guest: { ...guest, special_requests: ' Quiet please ' },
  },
  'single, deposit required': { service: depositService, requireDeposit: true },
  'single, deposit service not required': { service: depositService, requireDeposit: false },
  'single, deposit at a business that takes no cards': { service: depositService, requireDeposit: true, noCardPayments: true },
  'single, card hold': { service: holdService },
  'single, walk-in with a deposit service': { service: depositService, requireDeposit: true, source: 'walk-in' },
  'single, picked returning client at a partner, over availability': {
    guest: { ...guest, guest_id: 'g-1' },
    returningGuest: true,
    ownerVenueId: 'v-partner',
    overrideAvailability: true,
  },
  'single, at-home address': {
    collectClientAddress: true,
    guest: {
      ...guest,
      address_line1: ' 1 High St ',
      address_line2: '',
      address_city: 'Belfast',
      address_postcode: ' BT1 1AA ',
    },
  },
  'single, Any available': {
    service: { ...service, practitionerId: ANY_AVAILABLE_PRACTITIONER_ID },
    slot: { ...slot, practitioner_id: 'prac-9', practitioner_name: 'Lee' },
  },
  'multi, one business': { multiServiceSegments: plainSegments },
  'multi, deposit and hold required': { multiServiceSegments: segments, requireDeposit: true },
  'multi, at-home address and picked client': {
    multiServiceSegments: plainSegments,
    collectClientAddress: true,
    guest: { ...guest, guest_id: 'g-1', address_line1: '1 High St', address_city: 'Belfast' },
  },
  'multi, across businesses': { multiServiceSegments: segments, businessParts: parts, venueId: 'collective-1' },
  'multi, across businesses, one takes no cards': {
    multiServiceSegments: segments,
    businessParts: parts,
    venueId: 'collective-1',
    noCardVenueIds: ['v-nails'],
  },
};

describe('ConfirmStep create bodies', () => {
  for (const [name, props] of Object.entries(CASES)) {
    it(name, async () => {
      expect(await sent(props)).toMatchSnapshot();
    });
  }
});
