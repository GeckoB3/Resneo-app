/**
 * Dismissing Today's notices (owner, 3 Dec 2026): Dismiss hides a notice and takes it out of the
 * badge, changes nothing else, and the notice comes back only when something new is in it.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => Promise.resolve(mockStore.get(k) ?? null),
  setItemAsync: (k: string, v: string) => {
    mockStore.set(k, v);
    return Promise.resolve();
  },
  deleteItemAsync: (k: string) => {
    mockStore.delete(k);
    return Promise.resolve();
  },
}));
jest.mock('@/lib/queries/keys', () => ({ keyScope: () => 'user-1' }));
jest.mock('@/providers/VenueProvider', () => ({ useOptionalVenueContext: () => ({ venue: { id: 'venue-1' } }) }));

import {
  __resetDismissedNoticesForTests,
  cardsNotice,
  chargesOffNotice,
  depositsNotice,
  erasureNotice,
  feesNotice,
  snapshotCovered,
  useDismissedNotices,
} from '@/lib/today/dismissed-notices';

const A = '11111111-aaaa-4000-8000-000000000001';
const B = '22222222-bbbb-4000-8000-000000000002';
const C = '33333333-cccc-4000-8000-000000000003';

beforeEach(() => {
  mockStore.clear();
  __resetDismissedNoticesForTests();
});

describe('when a dismissed notice stays hidden', () => {
  it('stays hidden while it holds nothing new, and shows again for a new item', () => {
    const dismissed = { ids: [A, B], count: 2 };
    expect(snapshotCovered(dismissed, { ids: [A, B], count: 2 })).toBe(true);
    expect(snapshotCovered(dismissed, { ids: [A], count: 1 })).toBe(true);
    expect(snapshotCovered(dismissed, { ids: [A, C], count: 2 })).toBe(false);
    expect(snapshotCovered(null, { ids: [A], count: 1 })).toBe(false);
  });

  it('shows again when a count-only notice grows, or a warning changes', () => {
    expect(snapshotCovered({ ids: [], count: 4 }, { ids: [], count: 3 })).toBe(true);
    expect(snapshotCovered({ ids: [], count: 4 }, { ids: [], count: 5 })).toBe(false);
    expect(snapshotCovered({ ids: [], count: 1, text: 'Clients cannot pay online yet' }, { ids: [], count: 1, text: 'Something else' })).toBe(false);
  });

  it('builds each notice from what its card shows, and nothing for an empty card', () => {
    expect(feesNotice({ count: 3, items: [{ visit_id: A }, { visit_id: B }] })).toEqual({ ids: [A, B], count: 3 });
    expect(feesNotice({ count: 0, items: [] })).toBeNull();
    expect(depositsNotice({ count: 2, items: [{ booking_id: A }, { booking_id: B }] })).toEqual({ ids: [A, B], count: 2 });
    expect(depositsNotice({ items: [] })).toBeNull();
    expect(erasureNotice([{ id: C }])).toEqual({ ids: [C], count: 1 });
    expect(cardsNotice({ available: true, count: 4 })).toEqual({ ids: [], count: 4 });
    expect(cardsNotice({ available: false, count: 4 })).toBeNull();
    expect(chargesOffNotice({ title: 'Clients cannot pay online yet' })).toEqual({ ids: [], count: 1, text: 'Clients cannot pay online yet' });
    expect(chargesOffNotice(null)).toBeNull();
  });
});

describe('useDismissedNotices', () => {
  it('hides a dismissed notice, keeps it on the phone, and forgets it when asked', async () => {
    const { result } = await renderHook(() => useDismissedNotices());
    await waitFor(() => expect(result.current.ready).toBe(true));
    const now = { ids: [A, B], count: 2 };
    expect(result.current.isDismissed('deposits', now)).toBe(false);

    await act(async () => result.current.dismiss('deposits', now));
    expect(result.current.isDismissed('deposits', now)).toBe(true);
    // A new booking waiting brings it back.
    expect(result.current.isDismissed('deposits', { ids: [A, B, C], count: 3 })).toBe(false);
    // Other notices are untouched.
    expect(result.current.isDismissed('fees', now)).toBe(false);
    await waitFor(() => expect([...mockStore.keys()].some((k) => k.endsWith('_deposits'))).toBe(true));

    await act(async () => result.current.forget('deposits'));
    expect(result.current.isDismissed('deposits', now)).toBe(false);
    await waitFor(() => expect([...mockStore.keys()].some((k) => k.endsWith('_deposits'))).toBe(false));
  });

  it('reads an earlier dismissal back from the phone', async () => {
    const first = await renderHook(() => useDismissedNotices());
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    await act(async () => first.result.current.dismiss('cards', { ids: [], count: 4 }));
    await waitFor(() => expect(mockStore.size).toBe(1));
    await first.unmount();

    __resetDismissedNoticesForTests();
    const second = await renderHook(() => useDismissedNotices());
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    expect(second.result.current.isDismissed('cards', { ids: [], count: 4 })).toBe(true);
  });

  it('keeps no full ids: only short fingerprints, so a long list fits SecureStore', async () => {
    const { result } = await renderHook(() => useDismissedNotices());
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.dismiss('fees', { ids: [A], count: 1 }));
    await waitFor(() => expect(mockStore.size).toBe(1));
    expect([...mockStore.values()][0]).not.toContain(A);
    expect(result.current.isDismissed('fees', { ids: [A], count: 1 })).toBe(true);
  });
});
