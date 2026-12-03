import { EMPTY_CLOSE_THE_DAY, type CloseTheDayResponse } from '@/lib/close-the-day/close-the-day';
import {
  attentionBadgeLabel,
  attentionLine,
  closeTheDayCount,
  needsAttentionCount,
  todayButtonLabel,
  type NeedsAttentionParts,
} from '@/lib/today/needs-attention';

const visit = { booking_id: 'b' } as never;
const NONE: NeedsAttentionParts = {
  closeTheDay: null,
  feesToCharge: null,
  erasureRequests: 0,
  chargesOffWarning: false,
  waitingForCard: { available: true, count: 0 },
  depositsWaiting: null,
};

function day(over: Partial<CloseTheDayResponse>): CloseTheDayResponse {
  return { ...EMPTY_CLOSE_THE_DAY, ...over };
}

describe('needsAttentionCount (AP-6)', () => {
  it('is zero when nothing waits', () => {
    expect(needsAttentionCount(NONE)).toBe(0);
  });

  it("counts two bookings waiting for payment (the review's live case)", () => {
    expect(needsAttentionCount({ ...NONE, depositsWaiting: { count: 2, items: [{}, {}] } })).toBe(2);
  });

  it('adds every card that needs action', () => {
    expect(
      needsAttentionCount({
        closeTheDay: day({ day_over: true, visits: [visit, visit], earlier_visits: [visit], stale_open_sales: [] }),
        feesToCharge: { count: 3, items: [{}, {}, {}] },
        erasureRequests: 1,
        chargesOffWarning: true,
        waitingForCard: { available: true, count: 4 },
        depositsWaiting: { count: 2, items: [{}, {}] },
      }),
    ).toBe(3 + 3 + 1 + 1 + 4 + 2);
  });

  it('counts Close the day only when the card would show', () => {
    // Today's visits wait until the day is over.
    expect(closeTheDayCount(day({ day_over: false, visits: [visit, visit] }))).toBe(0);
    expect(closeTheDayCount(day({ day_over: false, visits: [visit], earlier_visits: [visit] }))).toBe(1);
    expect(closeTheDayCount(day({ day_over: true, visits: [visit], stale_open_sales: [{} as never] }))).toBe(2);
    expect(closeTheDayCount(null)).toBe(0);
  });

  it('counts nothing for a card that hides itself', () => {
    // An older server that cannot say which bookings wait for a card.
    expect(needsAttentionCount({ ...NONE, waitingForCard: { available: false, count: 7 } })).toBe(0);
    // A fees answer with a count but no rows.
    expect(needsAttentionCount({ ...NONE, feesToCharge: { count: 2, items: [] } })).toBe(0);
    expect(needsAttentionCount({ ...NONE, depositsWaiting: { count: 0, items: [] } })).toBe(0);
  });
});

describe('labels', () => {
  it('shows nothing for none and caps the badge at 99+', () => {
    expect(attentionBadgeLabel(0)).toBeUndefined();
    expect(attentionBadgeLabel(5)).toBe('5');
    expect(attentionBadgeLabel(120)).toBe('99+');
  });

  it('names the count for screen readers', () => {
    expect(todayButtonLabel(0)).toBe('Open Today overview');
    expect(todayButtonLabel(1)).toBe('Open Today overview, 1 thing needs your attention');
    expect(attentionLine(3)).toBe('3 things need your attention');
  });
});
