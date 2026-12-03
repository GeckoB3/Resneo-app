import { ApiError } from '@/lib/api/client';
import {
  LEAVE_CLASH_COPY,
  clashWhat,
  clashWhen,
  leaveClashesFrom,
  leaveOverBookings,
} from '@/lib/availability/leave-clashes';

const clash = {
  key: 'k1',
  booking_id: 'b1',
  booking_date: '2026-12-15',
  booking_time: '10:00:00',
  end_time: '11:00:00',
  client_name: 'Ada Lovelace',
  service_name: 'Cut + Colour',
};

describe('time off over appointments (DD-19)', () => {
  it('reads the 409 that asks to save over appointments', () => {
    const error = new ApiError('Anna already has 2 bookings...', 409, {
      error: 'Anna already has 2 bookings...',
      code: 'LEAVE_OVER_BOOKINGS',
      clashes: [clash],
      clashes_total: 2,
      clashes_truncated: false,
    });
    expect(leaveOverBookings(error)).toEqual({ clashes: [clash], total: 2, truncated: false });
  });

  it("keeps today's behaviour for an older web's 409 (no list) and other refusals", () => {
    expect(leaveOverBookings(new ApiError('Move or cancel them first.', 409, { error: 'Move or cancel them first.' }))).toBeNull();
    expect(leaveOverBookings(new ApiError('x', 400, { code: 'LEAVE_OVER_BOOKINGS', clashes: [clash] }))).toBeNull();
    expect(leaveOverBookings(new Error('x'))).toBeNull();
  });

  it('reads what is still in that time after a save', () => {
    expect(leaveClashesFrom({ id: 'l1', clashes: [] })).toEqual({ clashes: [], total: 0, truncated: false });
    expect(leaveClashesFrom({ id: 'l1' })).toBeNull();
    expect(leaveClashesFrom({ clashes: [clash, { booking_id: '' }], clashes_total: 60, clashes_truncated: true })).toEqual({
      clashes: [clash],
      total: 60,
      truncated: true,
    });
  });

  it('words the list as the web does', () => {
    expect(LEAVE_CLASH_COPY.title(1)).toBe('This appointment is in that time');
    expect(LEAVE_CLASH_COPY.title(3)).toBe('These 3 appointments are in that time');
    expect(LEAVE_CLASH_COPY.question).toBe(
      'Save the time off anyway? The appointments stay where they are; you can move or cancel them next.',
    );
    expect(LEAVE_CLASH_COPY.saved(3)).toBe('Time off saved. 3 appointments are still in that time.');
    expect(LEAVE_CLASH_COPY.saved(1)).toBe('Time off saved. 1 appointment is still in that time.');
    expect(clashWhen(clash)).toBe('Tue 15 Dec, 10:00–11:00');
    expect(clashWhat(clash)).toBe('Ada Lovelace · Cut + Colour');
    expect(JSON.stringify(LEAVE_CLASH_COPY)).not.toMatch(/\u2014/);
  });
});
