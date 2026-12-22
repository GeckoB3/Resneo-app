/**
 * The day, time and person are already known (a slot tapped on the calendar): a service, then
 * straight to the screen that creates the booking (UX audit AD-2). When that time cannot be had, it
 * is said first with its reason and can be booked anyway (AD-7). And a walk-in for "Any available"
 * goes to somebody who is free now (AD-3). The real slot check and time step run here, over stubbed
 * day availability.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BookingFormShellProvider, type BookingFormReport } from '@/components/booking-wizard/booking-form-shell';
import { ServiceBookingFlow } from '@/components/booking-wizard/ServiceBookingFlow';
import { ApiError } from '@/lib/api/client';
import type { AppointmentCatalogResponse } from '@/types/appointment-catalog';

const svc = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  duration_minutes: 30,
  buffer_minutes: 0,
  price_pence: 2500,
  deposit_pence: null,
  ...extra,
});
const mockCatalog = {
  practitioners: [
    { id: 'pat', name: 'Pat', services: [svc('cut', 'Cut'), svc('dry', 'Blow dry')] },
    { id: 'sam', name: 'Sam', services: [svc('cut', 'Cut', { duration_minutes: 45, price_pence: 4000 })] },
  ],
} as AppointmentCatalogResponse;

let mockParams: Record<string, string> = {};
/** Free starts by person for one service, and by start for a visit. */
let mockTimes: Record<string, string[]> = {};
let mockVisitTimes: string[] = [];
let mockDayError: Error | null = null;
/** No connection: a day not read yet has no answer and no error, and waits. */
let mockOffline = false;
const mockRefetch = jest.fn();
const mockValidate = jest.fn();

const slot = (person: string, time: string) => ({
  practitioner_id: person,
  practitioner_name: person === 'pat' ? 'Pat' : 'Sam',
  service_id: 'cut',
  service_name: 'Cut',
  start_time: `${time}:00`,
  duration_minutes: 30,
  price_pence: 2500,
});
const mockSlot = slot;

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/lib/queries/useValidateAppointmentSlot', () => ({
  useValidateAppointmentSlot: () => ({ mutateAsync: mockValidate, isPending: false }),
}));
jest.mock('@/lib/queries/useAppointmentCatalog', () => ({
  useAppointmentCatalog: () => ({ data: mockCatalog, isLoading: false, isError: false, error: null, refetch: jest.fn() }),
}));
jest.mock('@/lib/queries/useAppointmentAvailability', () => ({
  useAppointmentAvailability: ({ practitionerId, serviceId }: { practitionerId: string; serviceId: string }) => ({
    data: mockDayError || mockOffline
      ? undefined
      : {
          practitioners: [
            {
              id: practitionerId,
              slots: (mockTimes[practitionerId] ?? []).map((t) => ({ ...mockSlot(practitionerId, t), service_id: serviceId })),
            },
          ],
        },
    isLoading: false,
    isPaused: mockOffline,
    isFetching: false,
    isError: mockDayError !== null,
    error: mockDayError,
    refetch: mockRefetch,
  }),
  useAnyPractitionerAvailability: ({ practitionerIds }: { practitionerIds: string[] }) => ({
    slots: mockOffline ? [] : practitionerIds.flatMap((id) => (mockTimes[id] ?? []).map((t) => mockSlot(id, t))),
    isLoading: false,
    isPaused: mockOffline,
    isFetching: false,
    isError: false,
    error: null,
    unavailableCount: 0,
    unavailableReason: null,
    refetch: mockRefetch,
  }),
}));
jest.mock('@/lib/queries/useChainAvailability', () => ({
  chainAvailabilityPath: () => '/chain',
  useChainAvailability: () => ({
    data: {},
    slots: mockVisitTimes.map((t) => mockSlot('pat', t)),
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: mockRefetch,
  }),
}));
jest.mock('@/lib/queries/useServicesManage', () => ({
  useManagedServices: () => ({ data: { services: [{ id: 'cut', min_booking_notice_hours: 2 }] }, isLoading: false }),
}));
jest.mock('@/lib/queries/useVisitMonthDays', () => ({
  useVisitMonthDays: ({ dates }: { dates: string[] | null }) => ({ data: dates, isLoading: false, isFetching: false, isError: false }),
}));
jest.mock('@/lib/queries/useMonthAvailability', () => ({
  useMonthAvailability: () => ({ data: { available_dates: ['2026-06-15', '2026-06-20'] }, isLoading: false, isFetching: false }),
}));
jest.mock('@/lib/queries/useGuestDetail', () => ({ useGuestDetail: () => ({ data: null }) }));
jest.mock('@/lib/queries/useGuests', () => ({ useGuests: () => ({ data: { guests: [] }, isFetching: false }) }));
jest.mock('@/components/waitlist/WaitlistJoinSheet', () => ({ WaitlistJoinSheet: () => null }));
jest.mock('@/lib/queries/useBookingFormVenue', () => ({
  useBookingFormVenue: () => ({
    venueId: 'venue-1',
    timeZone: 'Europe/London',
    anyAvailableEnabled: true,
    isLinked: false,
  }),
}));
jest.mock('@/providers/LinkedVenueProvider', () => ({ useLinkedVenueContext: () => ({ ownerVenueId: null }) }));
jest.mock('@/lib/rebook-bootstrap', () => ({
  readAndClearRebookBootstrap: jest.fn().mockResolvedValue(null),
  resetRebookBootstrapGuard: jest.fn(),
}));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: { createBookingCompleted: 'x' }, track: jest.fn() }));
jest.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options?: { headerLeft?: () => React.ReactNode } }) =>
      typeof options?.headerLeft === 'function' ? options.headerLeft() : null,
  },
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

type ConfirmProps = {
  slot: { start_time: string; practitioner_id: string };
  date: string;
  service: { durationMinutes: number; pricePence: number | null };
  overrideAvailability: boolean;
  multiServiceSegments: { serviceId: string; startTime: string; practitionerId: string }[] | null;
  clientForm: React.ReactNode;
  belowSummary: React.ReactNode;
};
const mockConfirm: ConfirmProps[] = [];
/** The create itself is pinned by ConfirmStep's own suites; what the flow hands it is what matters. */
jest.mock('@/components/booking-wizard/ConfirmStep', () => {
  const { Text: T, View: V } = require('react-native');
  return {
    ConfirmStep: (props: ConfirmProps) => {
      mockConfirm.push(props);
      return (
        <V>
          <T>__confirm__</T>
          {props.belowSummary}
          {props.clientForm}
        </V>
      );
    },
  };
});

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
async function press(getEl: () => Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(getEl());
  });
}
async function renderFlow(params: Record<string, string>) {
  mockParams = params;
  await act(async () => {
    render(
      <SafeAreaProvider initialMetrics={safeAreaMetrics}>
        <BookingFormShellProvider
          value={{
            report: (next) => (reported = next),
            setMade: jest.fn(),
            creating: false,
            setCreating: jest.fn(),
            close: null,
          }}>
          <ServiceBookingFlow onCreated={jest.fn()} />
        </BookingFormShellProvider>
      </SafeAreaProvider>,
    );
  });
}
/** What the New booking screen was last told: is there anything to lose, and is there a page back. */
let reported: BookingFormReport | null = null;
const onConfirm = () => waitFor(() => expect(screen.getByText('__confirm__')).toBeTruthy());
const booked = () => mockConfirm.at(-1)!;

beforeEach(() => {
  mockTimes = { pat: ['10:00', '10:15', '10:30'], sam: ['10:15', '11:00'] };
  mockVisitTimes = ['10:15'];
  mockDayError = null;
  mockOffline = false;
  mockConfirm.length = 0;
  mockRefetch.mockReset();
  mockValidate.mockReset();
  mockValidate.mockResolvedValue({ ok: true, warnings: [] });
  jest.useFakeTimers({
    doNotFake: [
      'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
      'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick',
      'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime', 'performance',
    ],
  });
  // 09:00 in London (BST).
  jest.setSystemTime(new Date('2026-06-15T08:00:00Z'));
});
afterEach(() => {
  jest.useRealTimers();
});

const TAPPED = { date: '2026-06-20', time: '10:15', practitionerId: 'pat' };

describe('a tapped free slot', () => {
  it('needs one tap, the service, to reach the screen that creates the booking', async () => {
    await renderFlow(TAPPED);
    expect(screen.getByText('Sat 20 Jun, 10:15 with Pat')).toBeTruthy();
    await press(() => screen.getByText('Cut'));
    await onConfirm();
    expect(booked()).toMatchObject({ date: '2026-06-20', multiServiceSegments: null, overrideAvailability: false });
    expect(booked().slot).toMatchObject({ start_time: '10:15:00', practitioner_id: 'pat' });
    // Said at the top there too, with the client on the same screen.
    expect(screen.getByText('Sat 20 Jun, 10:15 with Pat')).toBeTruthy();
    expect(screen.getByPlaceholderText('Search name or phone')).toBeTruthy();
    // Back is the service again, not a check that would only return here.
    await press(() => screen.getByLabelText('Back'));
    expect(screen.getByText('Choose a service')).toBeTruthy();
  });

  it('keeps the review for a visit of several services', async () => {
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Choose more than one service'));
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Blow dry'));
    await press(() => screen.getByText('Continue'));
    await waitFor(() => expect(screen.getByText('Review the services')).toBeTruthy());
    expect(screen.getByText(/10:15–10:45/)).toBeTruthy();
    await press(() => screen.getByText('Continue to details'));
    await onConfirm();
    expect(booked().multiServiceSegments).toHaveLength(2);
  });

  it('adds a service from the confirm screen at the same time', async () => {
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await onConfirm();
    await press(() => screen.getByText('Add another service'));
    expect(screen.getByText(/1 service ·/)).toBeTruthy();
    await press(() => screen.getByText('Blow dry'));
    await press(() => screen.getByText('Continue'));
    await waitFor(() => expect(screen.getByText('Review the services')).toBeTruthy());
    expect(screen.getByText(/10:15–10:45/)).toBeTruthy();
  });

  it('Change puts the slot aside: everyone and every day, with the way back to it', async () => {
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Change'));
    expect(screen.getByText('You’ll choose the day, time and person after the service.')).toBeTruthy();
    await press(() => screen.getByText('Use Sat 20 Jun, 10:15 with Pat'));
    await press(() => screen.getByText('Change'));
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Continue'));
    // Pat and Sam both do a cut, so who comes first, then the day.
    await press(() => screen.getByText('Sam'));
    await waitFor(() => expect(screen.getByText('Choose a date')).toBeTruthy());
  });

  it('Change on the confirm screen offers that day’s times, another day, and someone else', async () => {
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await onConfirm();
    await press(() => screen.getByText('Change'));
    expect(screen.getByText('Choose a time')).toBeTruthy();
    expect(screen.queryByTestId('tapped-time-notice')).toBeNull();
    await press(() => screen.getByText('Someone else'));
    await press(() => screen.getByText('Sam'));
    // Sam is free then too, so the booking is with Sam at the same time.
    await onConfirm();
    expect(booked().slot).toMatchObject({ start_time: '10:15:00', practitioner_id: 'sam' });
    expect(screen.getByText('Sat 20 Jun, 10:15 with Sam')).toBeTruthy();

    await press(() => screen.getByText('Change'));
    await press(() => screen.getByText('Another day'));
    expect(screen.getByText('Choose a date')).toBeTruthy();
  });

  it('says when it could not check, and lets staff try again or choose a time', async () => {
    mockDayError = new Error('Could not reach the server.');
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    expect(screen.getByText('Could not reach the server.')).toBeTruthy();
    expect(screen.getByText('Choose a time')).toBeTruthy();
    expect(mockConfirm).toHaveLength(0);
  });
});

it('says it is offline rather than checking for ever, and goes on once back online', async () => {
  mockOffline = true;
  await renderFlow(TAPPED);
  await press(() => screen.getByText('Cut'));
  await waitFor(() => expect(screen.getByText('You seem to be offline')).toBeTruthy());
  expect(screen.queryByText('__confirm__')).toBeNull();
  // Back online the check answers by itself; here, once the service is chosen again.
  mockOffline = false;
  await press(() => screen.getByLabelText('Back'));
  await press(() => screen.getByText('Cut'));
  await onConfirm();
});

it('never calls a day full, or a time taken, with no connection to ask', async () => {
  mockOffline = true;
  await renderFlow({ intent: 'walk-in' });
  await press(() => screen.getByText('Cut'));
  await press(() => screen.getByText('Continue'));
  await press(() => screen.getByText('Any available'));
  await press(() => screen.getByText('Continue'));
  await waitFor(() => expect(screen.getByText('You seem to be offline')).toBeTruthy());
  expect(screen.queryByText('No times available')).toBeNull();
});

it('tells the screen when there is a booking to lose, and how to go back a page (AD-1)', async () => {
  await renderFlow(TAPPED);
  // A tapped slot is not work they would lose.
  expect(reported).toEqual({ started: false, back: null });
  await press(() => screen.getByText('Cut'));
  await onConfirm();
  expect(reported?.started).toBe(true);
  await act(async () => reported?.back?.());
  expect(screen.getByText('Choose a service')).toBeTruthy();
  expect(reported).toEqual({ started: true, back: null });
});

describe('a tapped slot that cannot be had', () => {
  it('names it with the reason, and books it anyway in one tap', async () => {
    mockTimes.pat = ['10:00', '10:45'];
    mockValidate.mockResolvedValue({ ok: true, warnings: ['Conflicts with another booking'] });
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await waitFor(() => expect(screen.getByText('10:15 is not free with Pat')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Pat has another booking then.')).toBeTruthy());
    expect(screen.getByText('10:45')).toBeTruthy();

    await press(() => screen.getByText('Book 10:15 anyway'));
    await onConfirm();
    expect(booked()).toMatchObject({ overrideAvailability: true });
    expect(booked().slot.start_time).toBe('10:15:00');
    expect(screen.getByText('What this overrides')).toBeTruthy();
    // In the same words as the step before, not the engine's.
    expect(screen.getByText(/Pat has another booking then\./)).toBeTruthy();
    expect(screen.queryByText(/Conflicts with/)).toBeNull();
  });

  it('stops overriding when a listed time is chosen instead', async () => {
    mockTimes.pat = ['10:00', '10:45'];
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Book 10:15 anyway'));
    await onConfirm();
    await press(() => screen.getByText('Change'));
    await press(() => screen.getByText('10:45'));
    await press(() => screen.getByText('Continue'));
    await onConfirm();
    expect(booked()).toMatchObject({ overrideAvailability: false });
    expect(screen.queryByText('What this overrides')).toBeNull();
  });

  it('forgets the check when staff go back before it answers', async () => {
    mockTimes.pat = ['10:45'];
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    let answer: (a: unknown) => void = () => {};
    mockValidate.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await press(() => screen.getByText('Book 10:15 anyway'));
    await press(() => screen.getByLabelText('Back'));
    await act(async () => answer({ ok: true, warnings: [] }));
    expect(screen.getByText('Choose a service')).toBeTruthy();
    expect(mockConfirm).toHaveLength(0);
  });

  it('with Override availability ticked, checks once and goes straight on, saying what it overrides', async () => {
    mockTimes.pat = [];
    mockValidate.mockResolvedValue({ ok: true, warnings: ['Outside working hours'] });
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Override availability'));
    await press(() => screen.getByText('Cut'));
    await onConfirm();
    expect(mockValidate).toHaveBeenCalledTimes(1);
    expect(booked()).toMatchObject({ overrideAvailability: true });
    expect(booked().slot).toMatchObject({ start_time: '10:15:00', practitioner_id: 'pat' });
    expect(screen.getByText(/Outside working hours/)).toBeTruthy();
  });

  it('keeps a refusal the override cannot lift, without the button', async () => {
    mockTimes.pat = [];
    mockValidate.mockResolvedValue({ ok: false, error: 'That person is no longer active.' });
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await waitFor(() => expect(screen.getByText('That person is no longer active.')).toBeTruthy());
    expect(screen.queryByText('Book 10:15 anyway')).toBeNull();
  });

  it('explains the notice period, and books inside it', async () => {
    // Today at 09:00, and a cut asks for two hours' notice.
    mockTimes.pat = ['10:15', '10:30', '11:30'];
    await renderFlow({ ...TAPPED, date: '2026-06-15' });
    await press(() => screen.getByText('Cut'));
    await waitFor(() => expect(screen.getByText('10:15 is too soon')).toBeTruthy());
    expect(screen.getByText('Cut needs 2 hours’ notice.')).toBeTruthy();
    // The other times inside it are there too, apart from those clients are offered.
    expect(screen.getByText('Short notice')).toBeTruthy();
    await press(() => screen.getByText('10:30'));
    await press(() => screen.getByText('Continue'));
    await onConfirm();
    expect(booked()).toMatchObject({ overrideAvailability: true });
    expect(booked().slot.start_time).toBe('10:30:00');
  });

  it('says a time earlier today has passed', async () => {
    mockTimes.pat = ['08:30', '11:30'];
    await renderFlow({ ...TAPPED, date: '2026-06-15', time: '08:30' });
    await press(() => screen.getByText('Cut'));
    await waitFor(() => expect(screen.getByText('08:30 has already passed')).toBeTruthy());
    expect(screen.queryByText('Short notice')).toBeNull();
  });

  it('takes a time that is not listed, and comes back to the list', async () => {
    mockTimes.pat = [];
    await renderFlow(TAPPED);
    await press(() => screen.getByText('Cut'));
    await waitFor(() => expect(screen.getByText('No times available')).toBeTruthy());
    await press(() => screen.getByText('Book a time anyway'));
    expect(screen.getByText('What time?')).toBeTruthy();
    await press(() => screen.getByLabelText('Back'));
    expect(screen.getByText('No times available')).toBeTruthy();
  });
});

describe('a walk-in for Any available', () => {
  async function startNow() {
    await renderFlow({ intent: 'walk-in' });
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Continue'));
    await press(() => screen.getByText('Any available'));
    await press(() => screen.getByText('Start Now'));
  }
  const answer = (byPerson: Record<string, string[]>) =>
    mockValidate.mockImplementation(async (body: { practitioner_id: string }) => ({
      ok: true,
      warnings: byPerson[body.practitioner_id] ?? [],
    }));

  it('goes to somebody who is free now, at their own length and price, and says who', async () => {
    answer({ pat: ['Conflicts with another booking'], sam: ['Past minimum notice window'] });
    await startNow();
    await onConfirm();
    expect(booked().slot).toMatchObject({ start_time: '09:00:00', practitioner_id: 'sam' });
    expect(booked().service).toMatchObject({ durationMinutes: 45, pricePence: 4000 });
    expect(booked().overrideAvailability).toBe(false);
    expect(screen.getByText('Sam is free now, so this walk-in is with Sam.')).toBeTruthy();
    expect(screen.getByText('Mon 15 Jun, 09:00 with Sam')).toBeTruthy();
  });

  it('asks when nobody is free, saying what each is doing, and books over it when chosen', async () => {
    answer({ pat: ['Conflicts with a break'], sam: ['Staff on leave this day'] });
    await startNow();
    await waitFor(() => expect(screen.getByText('Nobody is free now for Cut')).toBeTruthy());
    expect(screen.getByText('Pat is on a break then.')).toBeTruthy();
    expect(screen.getByText('Sam is on leave that day.')).toBeTruthy();
    expect(mockConfirm).toHaveLength(0);
    await press(() => screen.getByLabelText('Book anyway with Pat'));
    await onConfirm();
    expect(booked().slot.practitioner_id).toBe('pat');
    expect(booked().overrideAvailability).toBe(true);
    expect(screen.getByText(/Pat is on a break then\./)).toBeTruthy();
    expect(screen.queryByText(/Conflicts with/)).toBeNull();
  });

  it('says nothing about the time it was opened at, which nobody tapped', async () => {
    mockTimes = { pat: ['11:00'], sam: ['11:00'] };
    await renderFlow({ intent: 'walk-in', date: '2026-06-15', time: '08:37' });
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Continue'));
    await press(() => screen.getByText('Any available'));
    await press(() => screen.getByText('Continue'));
    await waitFor(() => expect(screen.getAllByText('11:00').length).toBeGreaterThan(0));
    expect(screen.queryByText(/08:37/)).toBeNull();
  });

  it('lets staff choose someone else', async () => {
    answer({});
    await startNow();
    await onConfirm();
    expect(booked().slot.practitioner_id).toBe('pat');
    await press(() => screen.getByText('Choose someone else'));
    await press(() => screen.getByLabelText('Choose Sam'));
    await onConfirm();
    expect(booked().slot.practitioner_id).toBe('sam');
    expect(screen.getByText('This walk-in is with Sam.')).toBeTruthy();
  });

  it('never guesses when it could not check: try again, or choose', async () => {
    mockValidate.mockRejectedValue(new ApiError('Offline', 0));
    await startNow();
    await waitFor(() => expect(screen.getByText(/We could not check who is free/)).toBeTruthy());
    expect(mockConfirm).toHaveLength(0);
    answer({ pat: ['Conflicts with another booking'] });
    await press(() => screen.getByText(/^try again$/i));
    await onConfirm();
    expect(booked().slot.practitioner_id).toBe('sam');
  });

  it('finds a person for each service of a visit, one free for each part', async () => {
    answer({ pat: ['Conflicts with another booking'] });
    mockValidate.mockImplementation(async (body: { practitioner_id: string; service_id: string }) => ({
      ok: true,
      // Pat cannot start the cut now, but is free for the blow dry after it.
      warnings: body.practitioner_id === 'pat' && body.service_id === 'cut' ? ['Conflicts with another booking'] : [],
    }));
    await renderFlow({ intent: 'walk-in' });
    await press(() => screen.getByText('Cut'));
    await press(() => screen.getByText('Blow dry'));
    await press(() => screen.getByText('Continue'));
    await press(() => within(screen.getByTestId('visit-people-service-1')).getByText('Pat'));
    await press(() => within(screen.getByTestId('visit-people-service-0')).getByText('Any available'));
    await press(() => screen.getByText('Continue'));
    await press(() => screen.getByText('Start Now'));
    await onConfirm();
    expect(booked().multiServiceSegments).toEqual([
      expect.objectContaining({ serviceId: 'cut', practitionerId: 'sam', startTime: '09:00', durationMinutes: 45 }),
      expect.objectContaining({ serviceId: 'dry', practitionerId: 'pat', startTime: '09:45' }),
    ]);
  });

  it('back from the question returns to the day', async () => {
    answer({ pat: ['Blocked time'], sam: ['Blocked time'] });
    await startNow();
    await waitFor(() => expect(screen.getByText('Nobody is free now for Cut')).toBeTruthy());
    await press(() => screen.getByLabelText('Back'));
    expect(screen.getByText('Choose a date')).toBeTruthy();
  });

  it('is not held to the notice a service asks for', async () => {
    mockTimes.pat = ['09:15'];
    await renderFlow({ ...TAPPED, date: '2026-06-15', time: '09:15', intent: 'walk-in' });
    await press(() => screen.getByText('Cut'));
    await onConfirm();
    expect(booked()).toMatchObject({ overrideAvailability: false });
    expect(booked().slot.start_time).toBe('09:15:00');
  });
});
