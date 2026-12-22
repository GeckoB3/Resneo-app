import { clientSearchEmpty, clientSearchNote } from '@/lib/booking/client-search-copy';
import { clientSearchSections, matchesBookingSearch, withClientSearchRows } from '@/lib/booking/client-search-rows';
import type { BookingListRow } from '@/types/booking-list';

function row(id: string, over: Partial<BookingListRow> = {}): BookingListRow {
  return {
    id,
    booking_date: '2026-12-21',
    booking_time: '10:00:00',
    party_size: 1,
    status: 'Booked',
    guest_name: 'Sarah Lyle',
    deposit_status: null,
    ...over,
  };
}
const NONE: ReadonlySet<string> = new Set();

describe('matchesBookingSearch (AD-4)', () => {
  it('matches the name, phone, email, service, option and reference', () => {
    const b = row('0a1b2c3d-0000-4000-8000-000000000001', {
      guest_phone: '+447700900123',
      guest_email: 'sarah@example.com',
      booking_item_name: 'Haircut',
      service_variant_name: 'Short Hair',
    });
    for (const term of ['sarah', '0900123', 'SARAH@', 'haircut', 'short hair', '0a1b2c3d', '0a1b2c3d0000']) {
      expect([term, matchesBookingSearch(b, term, NONE)]).toEqual([term, true]);
    }
    expect(matchesBookingSearch(b, 'george', NONE)).toBe(false);
  });

  it('keeps a client the server matched on something the row does not carry', () => {
    const b = row('b1', { guest_id: 'g1', guest_name: 'Sarah Lyle' });
    expect(matchesBookingSearch(b, 'sarah smith', new Set(['g1']))).toBe(true);
  });

  it('does not match everything on a term of hyphens', () => {
    expect(matchesBookingSearch(row('b1'), '--', NONE)).toBe(false);
  });
});

describe('withClientSearchRows', () => {
  it('lists each booking once', () => {
    const merged = withClientSearchRows([row('a')], [row('a'), row('b')]);
    expect(merged.map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('clientSearchSections', () => {
  it('puts upcoming first, soonest at the top, then the past, latest at the top', () => {
    const sections = clientSearchSections(
      [
        row('old', { booking_date: '2026-01-05' }),
        row('later', { booking_date: '2027-02-01' }),
        row('recent', { booking_date: '2026-12-20' }),
        row('today-late', { booking_time: '16:00:00' }),
        row('today-early', { booking_time: '09:00:00' }),
      ],
      '2026-12-21',
    );
    expect(sections.map((s) => [s.key, s.rows.map((r) => r.id)])).toEqual([
      ['upcoming', ['today-early', 'today-late', 'later']],
      ['past', ['recent', 'old']],
    ]);
  });

  it('leaves out a part with nothing in it', () => {
    expect(clientSearchSections([row('a')], '2026-12-21').map((s) => s.key)).toEqual(['upcoming']);
    expect(clientSearchSections([], '2026-12-21')).toEqual([]);
  });
});

describe('what the search says it looked through', () => {
  it('names the dates only linked businesses were searched on', () => {
    const base = { loading: false, moreClients: false, datesShown: 'Mon 21 Dec' };
    expect(clientSearchNote({ ...base, linkedShown: false })).not.toContain('Mon 21 Dec');
    expect(clientSearchNote({ ...base, linkedShown: true })).toContain('Mon 21 Dec');
  });

  it('names what was typed when nothing matched, and never claims every date when it was not', () => {
    const empty = clientSearchEmpty({ search: ' zed ', everyDate: false, datesShown: 'Mon 21 Dec', filtersOn: false });
    expect(empty.title).toContain('"zed"');
    expect(empty.message).not.toContain('every date');
    expect(clientSearchEmpty({ search: 'zed', everyDate: true, datesShown: 'x', filtersOn: false }).message).toContain('every date');
  });
});
