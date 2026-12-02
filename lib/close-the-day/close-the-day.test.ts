/**
 * Close the day's reading of `GET /api/venue/close-the-day` (web UX review DD-13, Phase 1): when
 * the card shows, how an odd answer is read, and what Mark complete sends for a visit.
 */
import {
  EMPTY_CLOSE_THE_DAY,
  normaliseCloseTheDay,
  planMarkComplete,
  shouldShowCloseTheDay,
  withoutSale,
  withoutVisit,
  type CloseTheDayResponse,
} from '@/lib/close-the-day/close-the-day';

const visit = {
  booking_id: 'b1',
  group_booking_id: null,
  booking_ids: ['b1'],
  date: '2026-12-02',
  start_time: '10:00',
  end_time: '11:00',
  client_name: 'Jane Murphy',
  services: ['Cut'],
  staff: ['Cara'],
  status: 'Booked' as const,
  arrived: false,
  owed_pence: 4500,
  currency: 'GBP' as const,
  checkout_available: true,
};

function day(partial: Partial<CloseTheDayResponse> = {}): CloseTheDayResponse {
  return { ...EMPTY_CLOSE_THE_DAY, date: '2026-12-02', now_local: '21:40', ...partial };
}

describe('shouldShowCloseTheDay', () => {
  it('waits for the day to be over before listing its visits', () => {
    expect(shouldShowCloseTheDay(day({ day_over: false, visits: [visit] }))).toBe(false);
    expect(shouldShowCloseTheDay(day({ day_over: true, visits: [visit] }))).toBe(true);
  });

  it('shows earlier visits and open sales whatever the hour', () => {
    expect(shouldShowCloseTheDay(day({ earlier_visits: [visit] }))).toBe(true);
    const sale = { sale_id: 's1', sale_number: 12, opened_at: '2026-11-30T10:00:00Z', client_name: null, to_pay_pence: 100, currency: 'GBP' as const };
    expect(shouldShowCloseTheDay(day({ stale_open_sales: [sale] }))).toBe(true);
  });

  it('hides an empty day, and no answer at all', () => {
    expect(shouldShowCloseTheDay(day({ day_over: true }))).toBe(false);
    expect(shouldShowCloseTheDay(null)).toBe(false);
    expect(shouldShowCloseTheDay(undefined)).toBe(false);
  });
});

describe('normaliseCloseTheDay', () => {
  it('reads the contract as the web sends it', () => {
    const body = {
      date: '2026-12-02',
      now_local: '21:40',
      last_end_time: '18:00',
      day_over: true,
      visits: [{ ...visit, start_time: '10:00:00', end_time: '11:00:00', status: 'Confirmed', currency: 'EUR' }],
      earlier_visits: [],
      stale_open_sales: [{ sale_id: 's1', sale_number: 12, opened_at: '2026-11-30T10:00:00Z', client_name: 'Sam', to_pay_pence: 2500, currency: 'GBP' }],
    };
    const read = normaliseCloseTheDay(body);
    expect(read.day_over).toBe(true);
    expect(read.last_end_time).toBe('18:00');
    expect(read.visits).toEqual([{ ...visit, status: 'Confirmed', currency: 'EUR' }]);
    expect(read.stale_open_sales[0]).toEqual(body.stale_open_sales[0]);
  });

  it('fills what an answer leaves out and drops rows it cannot act on', () => {
    const read = normaliseCloseTheDay({
      day_over: true,
      visits: [
        { booking_id: 'b2', status: 'Seated' },
        { booking_id: '', status: 'Booked' },
        { booking_id: 'b3', status: 'Completed' },
        null,
      ],
      stale_open_sales: [{ sale_number: 4 }],
    });
    expect(read.visits).toHaveLength(1);
    expect(read.visits[0]).toMatchObject({
      booking_id: 'b2',
      booking_ids: ['b2'],
      services: [],
      staff: [],
      owed_pence: null,
      currency: 'GBP',
      checkout_available: false,
      arrived: false,
    });
    expect(read.earlier_visits).toEqual([]);
    expect(read.stale_open_sales).toEqual([]);
  });

  it('reads anything unreadable as an empty day', () => {
    expect(normaliseCloseTheDay(null)).toEqual(EMPTY_CLOSE_THE_DAY);
    expect(normaliseCloseTheDay('oops')).toEqual(EMPTY_CLOSE_THE_DAY);
  });
});

describe('planMarkComplete', () => {
  it('starts, then completes, a booked or confirmed service (Booked to Completed is not allowed)', () => {
    expect(planMarkComplete({ booking_ids: ['b1'], status: 'Booked' })).toEqual([
      { bookingId: 'b1', status: 'Seated' },
      { bookingId: 'b1', status: 'Completed' },
    ]);
    expect(planMarkComplete({ booking_ids: ['b1'], status: 'Confirmed' })).toEqual([
      { bookingId: 'b1', status: 'Seated' },
      { bookingId: 'b1', status: 'Completed' },
    ]);
  });

  it('only completes a service already started', () => {
    expect(planMarkComplete({ booking_ids: ['b1'], status: 'Seated' })).toEqual([{ bookingId: 'b1', status: 'Completed' }]);
  });

  it("follows each service's own status in a visit of several, leaving a finished one alone", () => {
    const rows = new Map([
      ['a', 'Completed'],
      ['b', 'Seated'],
      ['c', 'Booked'],
      ['d', 'Cancelled'],
    ]);
    expect(planMarkComplete({ booking_ids: ['a', 'b', 'c', 'd', 'e'], status: 'Seated' }, rows)).toEqual([
      { bookingId: 'b', status: 'Completed' },
      { bookingId: 'c', status: 'Seated' },
      { bookingId: 'c', status: 'Completed' },
      // Not in the list read: the visit's own status stands for it.
      { bookingId: 'e', status: 'Completed' },
    ]);
  });
});

describe('withoutVisit and withoutSale', () => {
  it('take one row out wherever it is listed', () => {
    const data = day({
      visits: [visit],
      earlier_visits: [{ ...visit, booking_id: 'b9' }],
      stale_open_sales: [{ sale_id: 's1', sale_number: 1, opened_at: '', client_name: null, to_pay_pence: 0, currency: 'GBP' }],
    });
    expect(withoutVisit(data, 'b1').visits).toEqual([]);
    expect(withoutVisit(data, 'b9').earlier_visits).toEqual([]);
    expect(withoutSale(data, 's1').stale_open_sales).toEqual([]);
  });
});
