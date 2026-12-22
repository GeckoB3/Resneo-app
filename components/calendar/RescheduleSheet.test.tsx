/**
 * RescheduleSheet — the quick date/time/duration move behind booking detail's
 * "Reschedule" button.
 *
 * What is pinned here is the visit branch. A multi-service visit is N booking
 * rows, and this sheet used to PATCH the one it was opened on: moving it took
 * the visit's head away and left its tail behind, on a screen that gave no hint
 * the other services existed. A visit now goes through the visit endpoint, which
 * moves every service or none.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { RescheduleSheet, type RescheduleTarget } from './RescheduleSheet';

/** Render Sheet children inline — avoids gesture-handler/Modal in the test env. */
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

/** Both OS pickers stand in as buttons that make one known change. */
jest.mock('@/components/ui/TimePickerField', () => {
  const React = require('react');
  const { Text, Pressable } = require('react-native');
  return {
    TimePickerField: ({ onChange }: { onChange: (minutes: number) => void }) =>
      React.createElement(
        Pressable,
        { onPress: () => onChange(9 * 60 + 30) },
        React.createElement(Text, null, 'TIME_PICKER'),
      ),
  };
});

jest.mock('@/components/ui/DatePickerField', () => {
  const React = require('react');
  const { Text, Pressable } = require('react-native');
  return {
    DatePickerField: ({ onChange }: { onChange: (date: string) => void }) =>
      React.createElement(
        Pressable,
        { onPress: () => onChange('2026-08-11') },
        React.createElement(Text, null, 'DATE_PICKER'),
      ),
  };
});

const mockReschedule = jest.fn();
const mockNotify = jest.fn();
jest.mock('@/lib/queries/useBookingMutations', () => ({
  useRescheduleBooking: () => ({ mutateAsync: mockReschedule, isPending: false }),
  useNotifyBookingModification: () => ({ mutate: mockNotify, isPending: false }),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

/** The free times of the chosen day, and what they were asked for. */
let mockAvailability: Record<string, unknown> = {};
const mockAvailabilityAsk = jest.fn();
jest.mock('@/lib/queries/useAppointmentAvailability', () => ({
  useAppointmentAvailability: (ask: unknown) => {
    mockAvailabilityAsk(ask);
    return mockAvailability;
  },
}));

const mockVisitSchedule = jest.fn();
jest.mock('@/lib/queries/useVisitMutations', () => ({
  useVisitSchedule: () => ({ mutateAsync: mockVisitSchedule, isPending: false }),
}));

/** A visit across businesses (web split-visit plan 7.5): the other businesses' services, by link. */
let mockPartnerLines: Map<string, unknown[]> = new Map();
jest.mock('@/lib/queries/useVisitPartnerLines', () => ({ useVisitPartnerLines: () => mockPartnerLines }));
let mockMoveAllOption: { can_move_all: boolean; message: string | null; expected: unknown[] } | undefined;
const mockMoveWholeVisit = jest.fn();
jest.mock('@/lib/queries/useMoveWholeVisit', () => ({
  useMoveWholeVisitOption: () => ({ data: mockMoveAllOption, refetch: jest.fn() }),
  useMoveWholeVisit: () => ({ mutateAsync: mockMoveWholeVisit, isPending: false }),
}));

jest.mock('@/lib/queries/useStaffMe', () => ({
  useStaffMe: () => ({ data: { staff: { role: 'admin' } } }),
}));

const TARGET: RescheduleTarget = {
  id: 'bk-1',
  guestName: 'Alex Rivera',
  date: '2026-08-10',
  time: '14:00:00',
  durationMinutes: 60,
};

/** The same booking as one service of a three-service visit running 14:00–16:15. */
const VISIT_TARGET: RescheduleTarget = {
  ...TARGET,
  durationMinutes: 135,
  visit: {
    groupBookingId: 'grp-1',
    startHm: '14:00',
    endHm: '16:15',
    serviceCount: 3,
    serviceNames: ['Cut & Blow Dry', 'Olaplex Treatment', 'Toner'],
    leadBookingId: 'bk-lead',
    services: [
      { bookingId: 'bk-lead', startHm: '14:00', durationMinutes: 45 },
      { bookingId: 'bk-1', startHm: '14:45', durationMinutes: 60 },
      { bookingId: 'bk-3', startHm: '16:00', durationMinutes: 15 },
    ],
    spansDays: false,
  },
};

const onClose = jest.fn();

beforeEach(() => {
  mockReschedule.mockClear();
  mockReschedule.mockResolvedValue({});
  mockVisitSchedule.mockClear();
  mockVisitSchedule.mockResolvedValue({ ok: true, services: [{ id: 'bk-lead' }] });
  onClose.mockClear();
});

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(label));
  });
}

async function step(label: string, direction: 'increment' | 'decrement') {
  await act(async () => {
    fireEvent(screen.getByLabelText(label), 'accessibilityAction', {
      nativeEvent: { actionName: direction },
    });
  });
}

describe('RescheduleSheet', () => {
  describe('an ordinary booking', () => {
    it('moves the one booking, as it always has', async () => {
      await render(<RescheduleSheet target={TARGET} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Confirm move');

      expect(mockVisitSchedule).not.toHaveBeenCalled();
      expect(mockReschedule).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-08-10', time: '09:30:00', deferGuestNotification: true }),
      );
      // Saved, and the client is not told until staff say (AD-5).
      expect(screen.getByText('Booking moved')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('sends an appointment’s end, so a move keeps its length', async () => {
      // Without an end or a duration the server gives an appointment its
      // catalogue length: a 13:00-14:05 move with a 10-minute add-on and a
      // custom length was saved as 13:00-13:45 (app device test, 2026-09-23).
      await render(<RescheduleSheet target={{ ...TARGET, keepLength: true }} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Confirm move');

      const call = mockReschedule.mock.calls[0]![0] as Record<string, unknown>;
      expect(call).toEqual(expect.objectContaining({ time: '09:30:00', endTime: '10:30:00' }));
      expect(call.durationMinutes).toBeUndefined();
    });

    it('sends neither for a table booking, which the server sizes itself', async () => {
      await render(<RescheduleSheet target={TARGET} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Confirm move');

      const call = mockReschedule.mock.calls[0]![0] as Record<string, unknown>;
      expect(call.endTime).toBeUndefined();
      expect(call.durationMinutes).toBeUndefined();
    });
  });

  describe('a multi-service visit', () => {
    it('says every service moves together, and names them', async () => {
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      expect(screen.getByText('Reschedule visit')).toBeTruthy();
      expect(
        screen.getByText('All 3 services move together: Cut & Blow Dry, Olaplex Treatment, Toner.'),
      ).toBeTruthy();
      expect(screen.getByText('Move whole visit')).toBeTruthy();
    });

    it('moves the whole visit through the visit endpoint', async () => {
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Move whole visit');

      // The PATCH that would have left services 2 and 3 behind.
      expect(mockReschedule).not.toHaveBeenCalled();
      expect(mockVisitSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          shift: { booking_date: '2026-08-10', booking_time: '09:30:00' },
          defer_modification_guest_notification: true,
        }),
      );
      expect(screen.getByText('Visit moved')).toBeTruthy();
    });

    it('carries the date as well as the time', async () => {
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await press('DATE_PICKER');
      await press('Move whole visit');

      expect(mockVisitSchedule).toHaveBeenCalledWith(
        expect.objectContaining({ shift: expect.objectContaining({ booking_date: '2026-08-11' }) }),
      );
    });

    it('puts an edited length on the last service, naming every row', async () => {
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await step('Visit length', 'increment');
      await press('Move whole visit');

      const body = mockVisitSchedule.mock.calls[0][0];
      expect(body.shift).toBeUndefined();
      expect(body.known_booking_ids).toEqual(['bk-lead', 'bk-1', 'bk-3']);
      expect(body.services[2]).toEqual(
        expect.objectContaining({ booking_id: 'bk-3', booking_time: '16:00:00', duration_minutes: 16 }),
      );
    });

    it('leaves the length out when it did not change', async () => {
      // Naming the services would re-assert every row; a move stays a shift.
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Move whole visit');

      expect(mockVisitSchedule.mock.calls[0][0].services).toBeUndefined();
      expect(mockVisitSchedule.mock.calls[0][0].shift).toBeDefined();
    });

    it('floors the length at what the last service can give up', async () => {
      // A length change is the last service's alone (web #187): the 15-minute
      // toner can go down to 5, so the 135-minute visit floors at 125.
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      for (let i = 0; i < 130; i += 1) await step('Visit length', 'decrement');
      expect(screen.getByLabelText('Visit length').props.accessibilityValue?.text).toBe('2h 5m');
    });

    it('surfaces the endpoint’s refusal verbatim, naming the service that blocked it', async () => {
      const { ApiError } = require('@/lib/api/client');
      mockVisitSchedule.mockRejectedValue(
        new ApiError(
          'Toner cannot go to 11:45: Slot unavailable. The visit was not moved.',
          409,
          {},
        ),
      );
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await press('TIME_PICKER');
      await press('Move whole visit');

      expect(
        screen.getByText('Toner cannot go to 11:45: Slot unavailable. The visit was not moved.'),
      ).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps the client in two places only when the same move is saved again (split-visit plan G13)', async () => {
      const { ApiError } = require('@/lib/api/client');
      const message =
        'This overlaps another service in the same visit, so the client would be in two places. Save again to keep it.';
      mockVisitSchedule.mockRejectedValueOnce(
        new ApiError(message, 409, {
          error: message,
          code: 'visit_overlap',
          visit_overlaps: [
            { booking_id: 'bk-3', other_id: 'mani', other_name: 'Gel Manicure with Steph', venue_name: null, start: '16:05' },
          ],
        }),
      );
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await step('Visit length', 'increment');
      await press('Move whole visit');

      // The first save is refused: nothing acknowledged, and staff are told where the client would be.
      expect(mockVisitSchedule.mock.calls[0][0].acknowledge_visit_overlap).toBeUndefined();
      expect(
        screen.getByText('Gel Manicure with Steph is at 16:05, so the client would be in two places.'),
      ).toBeTruthy();
      expect(screen.getByText(message)).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();

      // The second save of the same move keeps it.
      await press('Move whole visit');
      expect(mockVisitSchedule.mock.calls[1][0].acknowledge_visit_overlap).toBe(true);
      expect(onClose).toHaveBeenCalled();
    });

    it('asks again when the move changes after the overlap was shown', async () => {
      const { ApiError } = require('@/lib/api/client');
      mockVisitSchedule.mockRejectedValueOnce(
        new ApiError('Overlap', 409, { error: 'Overlap', code: 'visit_overlap' }),
      );
      await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
      await step('Visit length', 'increment');
      await press('Move whole visit');
      await step('Visit length', 'increment');
      await press('Move whole visit');

      expect(mockVisitSchedule.mock.calls[1][0].acknowledge_visit_overlap).toBeUndefined();
    });
  });
});

describe('RescheduleSheet: a visit across businesses (web split-visit plan 7.5)', () => {
  const LINE = {
    booking_id: 'bk-gel',
    linked_visit_id: 'lv-1',
    venue_id: 'v-nails',
    venue_name: 'SV Nails',
    booking_date: '2026-08-10',
    start_time: '15:00',
    end_time: '15:30',
    service_name: 'Gel Manicure',
    person_name: 'Bea',
    status: 'Booked',
  };
  const LINKED: RescheduleTarget = { ...TARGET, linkedVisitId: 'lv-1' };

  beforeEach(() => {
    mockPartnerLines = new Map([['lv-1', [LINE]]]);
    mockMoveWholeVisit.mockReset();
    mockMoveWholeVisit.mockResolvedValue({ ok: true });
    mockReschedule.mockReset();
    mockReschedule.mockResolvedValue({});
  });

  afterEach(() => {
    mockPartnerLines = new Map();
    mockMoveAllOption = undefined;
  });

  it('moves only this business when the person may not move every part', async () => {
    mockMoveAllOption = { can_move_all: false, message: null, expected: [] };
    await render(<RescheduleSheet target={LINKED} onClose={jest.fn()} />);
    expect(screen.getByText('Alex Rivera also has Gel Manicure with Bea at SV Nails at 15:00.')).toBeTruthy();
    expect(screen.getByText('This moves your services only.')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('TIME_PICKER'));
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Confirm move'));
    });
    expect(mockReschedule).toHaveBeenCalled();
    expect(mockMoveWholeVisit).not.toHaveBeenCalled();
  });

  it("moves every business's services together when chosen", async () => {
    const expected = [{ booking_id: 'bk-1', updated_at: 't' }];
    mockMoveAllOption = { can_move_all: true, message: null, expected };
    await render(<RescheduleSheet target={LINKED} onClose={jest.fn()} />);
    await act(async () => {
      fireEvent(screen.getByTestId('move-all-switch'), 'valueChange', true);
    });
    await act(async () => {
      fireEvent.press(screen.getByText('TIME_PICKER'));
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Confirm move'));
    });
    expect(mockMoveWholeVisit).toHaveBeenCalledWith({
      anchor_booking_id: 'bk-1',
      booking_date: '2026-08-10',
      booking_time: '09:30',
      expected,
      defer_modification_guest_notification: true,
    });
    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it("leaves the booking being moved out of what the client 'also has' (the host moving a member's booking)", async () => {
    mockMoveAllOption = { can_move_all: true, message: null, expected: [] };
    mockPartnerLines = new Map([
      ['lv-1', [{ ...LINE, booking_id: 'bk-1', service_name: 'Root Tint', start_time: '14:00' }, LINE]],
    ]);
    await render(<RescheduleSheet target={LINKED} onClose={jest.fn()} />);
    expect(screen.getByText('Alex Rivera also has Gel Manicure with Bea at SV Nails at 15:00.')).toBeTruthy();
    expect(screen.queryByText(/Root Tint/)).toBeNull();
  });
});

describe('RescheduleSheet: telling the client (AD-5)', () => {
  beforeEach(() => {
    mockNotify.mockReset();
    mockMoveWholeVisit.mockReset();
    mockMoveWholeVisit.mockResolvedValue({ ok: true });
    Object.values(mockToast).forEach((f) => f.mockClear());
  });

  async function move(target: RescheduleTarget, button = 'Confirm move') {
    await render(<RescheduleSheet target={target} onClose={onClose} />);
    await press('TIME_PICKER');
    await press(button);
  }

  it('sends the held message on Notify, and says what the server says went', async () => {
    mockNotify.mockImplementation((_input, { onSuccess }) => onSuccess({ emailSent: true, smsSent: false }));
    await move(TARGET);
    await press('Notify Alex Rivera');
    expect(mockNotify).toHaveBeenCalledWith({ bookingId: 'bk-1' }, expect.anything());
    expect(mockToast.success).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('never claims a message that was not sent', async () => {
    mockNotify.mockImplementation((_input, { onSuccess }) => onSuccess({ skipped: true, skippedReason: 'Off.' }));
    await move(TARGET);
    await press('Notify Alex Rivera');
    expect(mockToast.success).not.toHaveBeenCalled();
    expect(mockToast.info).toHaveBeenCalledWith('Off.');
  });

  it('tells a visit once, against its first service', async () => {
    await move(VISIT_TARGET, 'Move whole visit');
    await press('Notify Alex Rivera');
    expect(mockNotify.mock.calls.map((c) => c[0])).toEqual([{ bookingId: 'bk-lead' }]);
  });

  it('tells nobody on "Don\'t notify"', async () => {
    await move(TARGET);
    await press("Don't notify");
    expect(mockNotify).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('puts the booking back where it was on Undo, and tells nobody', async () => {
    await move({ ...TARGET, keepLength: true });
    await press('Undo change');
    expect(mockReschedule).toHaveBeenLastCalledWith({
      date: '2026-08-10',
      time: '14:00:00',
      endTime: '15:00:00',
      skipGuestNotification: true,
    });
    expect(mockNotify).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('puts a visit whose length also changed back row by row', async () => {
    await render(<RescheduleSheet target={VISIT_TARGET} onClose={onClose} />);
    await press('TIME_PICKER');
    await step('Visit length', 'increment');
    await press('Move whole visit');
    await press('Undo change');
    const body = mockVisitSchedule.mock.calls[1][0];
    expect(body.services.map((x: Record<string, unknown>) => [x.booking_id, x.booking_time, x.duration_minutes])).toEqual([
      ['bk-lead', '14:00:00', 45],
      ['bk-1', '14:45:00', 60],
      ['bk-3', '16:00:00', 15],
    ]);
    expect(body.skip_booking_modification_guest_notification).toBe(true);
  });

  it('asks nothing when only the length changed: the client is due when they were', async () => {
    const onLengthChanged = jest.fn();
    await render(<RescheduleSheet target={TARGET} onClose={onClose} onLengthChanged={onLengthChanged} />);
    await step('Duration', 'increment');
    await press('Confirm move');
    expect(mockReschedule).toHaveBeenCalledWith(expect.objectContaining({ skipGuestNotification: true }));
    expect(screen.queryByTestId('reschedule-notify')).toBeNull();
    expect(onLengthChanged).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('stays on the question when Undo is refused', async () => {
    await move(TARGET);
    mockReschedule.mockRejectedValueOnce(new Error('taken'));
    await press('Undo change');
    expect(mockToast.error).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Booking moved')).toBeTruthy();
  });
});

describe('RescheduleSheet: free times (AD-5)', () => {
  const FREE = { serviceId: 'svc', practitionerId: 'cal-1', variantId: 'opt', ownerVenueId: null };
  const slot = (start_time: string) => ({ practitioner_id: 'cal-1', practitioner_name: 'Bea', service_id: 'svc', start_time });
  const refetch = jest.fn();

  beforeEach(() => {
    mockAvailabilityAsk.mockClear();
    refetch.mockClear();
    mockAvailability = {
      isLoading: false,
      isError: false,
      refetch,
      data: { practitioners: [{ id: 'cal-1', slots: [slot('11:15:00'), slot('14:00:00')] }] },
    };
  });

  it('books the free time that was tapped, and marks where the booking is now', async () => {
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: FREE }} onClose={onClose} />);
    expect(screen.getByText('14:00 · now')).toBeTruthy();
    await press('11:15');
    await press('Confirm move');
    expect(mockReschedule).toHaveBeenCalledWith(expect.objectContaining({ time: '11:15:00' }));
  });

  it('asks for the length booked, on the day chosen, leaving the booking itself out', async () => {
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: FREE }} onClose={onClose} />);
    await press('DATE_PICKER');
    expect(mockAvailabilityAsk).toHaveBeenLastCalledWith(
      expect.objectContaining({
        date: '2026-08-11',
        serviceId: 'svc',
        practitionerId: 'cal-1',
        variantId: 'opt',
        durationMinutes: 60,
        excludeBookingId: 'bk-1',
      }),
    );
  });

  it('leaves every service of a visit out of its own way', async () => {
    await render(<RescheduleSheet target={{ ...VISIT_TARGET, freeTimes: FREE }} onClose={onClose} />);
    expect(mockAvailabilityAsk).toHaveBeenLastCalledWith(
      expect.objectContaining({ durationMinutes: 135, excludeBookingIds: ['bk-lead', 'bk-1', 'bk-3'] }),
    );
  });

  it('offers a way on when the times cannot be read', async () => {
    mockAvailability = { isLoading: false, isError: true, refetch };
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: FREE }} onClose={onClose} />);
    await press('Try again');
    expect(refetch).toHaveBeenCalled();
    await press('TIME_PICKER');
    await press('Confirm move');
    expect(mockReschedule).toHaveBeenCalled();
  });

  it('does not call a day full when there is no connection to ask', async () => {
    mockAvailability = { isLoading: false, isError: false, isPaused: true, refetch, data: undefined };
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: FREE }} onClose={onClose} />);
    expect(screen.getByText(/You seem to be offline/)).toBeTruthy();
    expect(screen.queryByText(/No free times/)).toBeNull();
  });

  it('gives the server’s reason for a day with none', async () => {
    mockAvailability = { isLoading: false, isError: false, refetch, data: { practitioners: [], unavailable_reason: 'Closed that day.' } };
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: FREE }} onClose={onClose} />);
    expect(screen.getByText(/^Closed that day\./)).toBeTruthy();
  });

  it('asks for none where one list cannot answer', async () => {
    await render(<RescheduleSheet target={{ ...TARGET, freeTimes: null }} onClose={onClose} />);
    expect(mockAvailabilityAsk).not.toHaveBeenCalled();
  });
});
