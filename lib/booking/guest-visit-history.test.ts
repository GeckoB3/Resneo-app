import {
  guestVisitHistory,
  newHereVisitParts,
  visitHistoryCaption,
  visitHistoryCountLabel,
} from '@/lib/booking/guest-visit-history';

const day = (iso: string) => `day(${iso})`;

describe('guestVisitHistory', () => {
  it('leaves the totals alone before the booking is seated', () => {
    expect(
      guestVisitHistory({ status: 'Booked', visitCount: 3, lastVisitDate: '2026-08-01' }),
    ).toEqual({ priorVisits: 3, priorVisitsAll: 3, lastVisitDate: '2026-08-01' });
  });

  it('takes this booking back out once it is Seated', () => {
    // The device case: a 21 Sep booking marked Arrived on 12 Sep for a guest
    // with no other bookings. The server made it 1 visit / last visit today.
    expect(
      guestVisitHistory({ status: 'Seated', visitCount: 1, lastVisitDate: '2026-09-12' }),
    ).toEqual({ priorVisits: 0, priorVisitsAll: 0, lastVisitDate: null });
  });

  it('does the same for a Completed booking', () => {
    expect(
      guestVisitHistory({ status: 'Completed', visitCount: 4, lastVisitDate: '2026-09-12' }),
    ).toEqual({ priorVisits: 3, priorVisitsAll: 3, lastVisitDate: null });
  });

  it.each(['Pending', 'Confirmed', 'Cancelled', 'No-Show'])(
    'does not subtract for %s',
    (status) => {
      expect(guestVisitHistory({ status, visitCount: 2, lastVisitDate: null }).priorVisits).toBe(2);
    },
  );

  it('counts a visit once across all of its services', () => {
    // Device case: seating the 09:00 service of a two-service visit left the
    // 11:30 one reading "2 previous visits" while the 09:00 one read "1".
    const args = { visitCount: 2, lastVisitDate: '2026-09-12' };
    expect(
      guestVisitHistory({ ...args, status: 'Booked', siblingStatuses: ['Seated', 'Booked'] }),
    ).toEqual({ priorVisits: 1, priorVisitsAll: 1, lastVisitDate: null });
    // No sibling seated yet: nothing has been counted.
    expect(
      guestVisitHistory({ ...args, status: 'Booked', siblingStatuses: ['Booked', 'Confirmed'] }),
    ).toEqual({ priorVisits: 2, priorVisitsAll: 2, lastVisitDate: '2026-09-12' });
  });

  it('never goes negative, and treats missing values as none', () => {
    expect(guestVisitHistory({ status: 'Seated', visitCount: 0, lastVisitDate: null })).toEqual({
      priorVisits: 0,
      priorVisitsAll: 0,
      lastVisitDate: null,
    });
    expect(
      guestVisitHistory({ status: undefined, visitCount: undefined, lastVisitDate: undefined }),
    ).toEqual({ priorVisits: 0, priorVisitsAll: 0, lastVisitDate: null });
  });
});

describe('visitHistoryCaption', () => {
  it('names the date when there is one to name', () => {
    expect(visitHistoryCaption({ priorVisits: 2, priorVisitsAll: 2, lastVisitDate: '2026-08-01' }, day)).toBe(
      'Last visit day(2026-08-01)',
    );
  });

  it('falls back to the count when the stamp was this booking', () => {
    expect(visitHistoryCaption({ priorVisits: 1, priorVisitsAll: 1, lastVisitDate: null }, day)).toBe(
      '1 previous visit',
    );
    expect(visitHistoryCaption({ priorVisits: 3, priorVisitsAll: 3, lastVisitDate: null }, day)).toBe(
      '3 previous visits',
    );
  });

  it('says First visit only when nothing precedes this booking', () => {
    expect(visitHistoryCaption({ priorVisits: 0, priorVisitsAll: 0, lastVisitDate: null }, day)).toBe('First visit');
  });
});

describe('visitHistoryCountLabel', () => {
  it('pluralises, and calls no history a first visit', () => {
    expect(visitHistoryCountLabel({ priorVisits: 0, priorVisitsAll: 0, lastVisitDate: '2026-08-01' })).toBe(
      'First visit',
    );
    expect(visitHistoryCountLabel({ priorVisits: 1, priorVisitsAll: 1, lastVisitDate: null })).toBe('1 previous visit');
    expect(visitHistoryCountLabel({ priorVisits: 2, priorVisitsAll: 2, lastVisitDate: null })).toBe(
      '2 previous visits',
    );
  });
});

// A client shared across a collective: Brendan has 82 visits at Aura (imported) and none at Jenny
// at Aura, so Jenny's record says 0 and the combined figure says 82 (staging, 10 Dec 2026).
describe('a client shared across a collective', () => {
  it('reads the combined figure only to stop calling a known client new', () => {
    const h = guestVisitHistory({ status: 'Booked', visitCount: 0, lastVisitDate: null, combinedVisitCount: 82 });
    expect(h).toEqual({ priorVisits: 0, priorVisitsAll: 82, lastVisitDate: null });
    expect(visitHistoryCountLabel(h)).toBe('First visit here · 82 visits at other businesses');
    expect(visitHistoryCaption(h, day)).toBe('First visit here · 82 visits at other businesses');
  });

  it('names the business on a partner booking', () => {
    const h = guestVisitHistory({ status: 'Booked', visitCount: 0, lastVisitDate: null, combinedVisitCount: 1 });
    expect(visitHistoryCountLabel(h, 'Jenny at Aura')).toBe(
      'First visit at Jenny at Aura · 1 visit at another business',
    );
  });

  it('takes this visit out of both figures once it is seated', () => {
    // Seated at Jenny: her record says 1, and the combined figure follows it to 83.
    const h = guestVisitHistory({ status: 'Seated', visitCount: 1, lastVisitDate: '2026-12-17', combinedVisitCount: 83 });
    expect(h).toEqual({ priorVisits: 0, priorVisitsAll: 82, lastVisitDate: null });
    expect(newHereVisitParts(h)?.elsewhere).toBe('82 visits at other businesses');
  });

  it('keeps the business own line for a client who has been here', () => {
    const h = guestVisitHistory({ status: 'Booked', visitCount: 3, lastVisitDate: '2026-08-01', combinedVisitCount: 85 });
    expect(newHereVisitParts(h)).toBeNull();
    expect(visitHistoryCaption(h, day)).toBe('Last visit day(2026-08-01)');
    expect(visitHistoryCountLabel(h)).toBe('3 previous visits');
  });

  it('says First visit when nobody has seen them, and copes with an older server', () => {
    expect(visitHistoryCountLabel(guestVisitHistory({ status: 'Booked', visitCount: 0, lastVisitDate: null, combinedVisitCount: 0 }))).toBe('First visit');
    expect(visitHistoryCountLabel(guestVisitHistory({ status: 'Booked', visitCount: 0, lastVisitDate: null, combinedVisitCount: null }))).toBe('First visit');
    expect(visitHistoryCountLabel(guestVisitHistory({ status: 'Booked', visitCount: 0, lastVisitDate: null }))).toBe('First visit');
  });

  it('never reads a combined figure below the business own', () => {
    // A hidden or lagging combined figure can never take visits away.
    expect(guestVisitHistory({ status: 'Booked', visitCount: 4, lastVisitDate: null, combinedVisitCount: 2 }).priorVisitsAll).toBe(4);
  });
});
