import { showCancelledLabel, splitCancelledLines } from '@/lib/bookings/cancelled-lines';

const rows = [
  { id: 'a', status: 'Booked' },
  { id: 'b', status: 'Cancelled' },
  { id: 'c', status: 'Seated' },
  { id: 'd', status: 'Cancelled' },
];

describe('cancelled lines on the Appointments tab (DD-17; final check, 3 Dec 2026)', () => {
  it('holds cancelled rows back and counts only the live ones', () => {
    const out = splitCancelledLines(rows, false);
    expect(out.visible.map((r) => r.id)).toEqual(['a', 'c']);
    expect(out.live.map((r) => r.id)).toEqual(['a', 'c']);
    expect(out.cancelledCount).toBe(2);
  });

  it('lists every row, in order, once they are shown; the live count is unchanged', () => {
    const out = splitCancelledLines(rows, true);
    expect(out.visible.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(out.live).toHaveLength(2);
  });

  it('says what the toggle does, as the web', () => {
    expect(showCancelledLabel(false, 4)).toBe('Show cancelled (4)');
    expect(showCancelledLabel(true, 4)).toBe('Hide cancelled');
  });
});
