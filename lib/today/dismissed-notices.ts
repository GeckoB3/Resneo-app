/**
 * Dismissing a notice on Today (owner, 3 Dec 2026): each of Today's notices that the needs-attention
 * badge counts (fees to charge, clients asking to be deleted, the payments warning, bookings waiting
 * for a card, bookings waiting for a deposit) has a Dismiss button. It does nothing to the bookings,
 * fees or requests: it only hides the notice and takes it out of the badge.
 *
 * A dismissed notice comes back when something NEW is in it: a fee, deposit or deletion request the
 * dismissed notice did not hold, more bookings waiting for a card than when it was dismissed, or a
 * different payments warning. When a notice empties (nothing waits any more), its dismissal is
 * forgotten, so the next thing to arrive shows.
 *
 * Kept on this phone for each person and business (SecureStore, one entry per kind so each stays
 * well under its 2 KB value limit). Signing out leaves it: it is keyed by the person.
 */
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { keyScope } from '@/lib/queries/keys';
import { useOptionalVenueContext } from '@/providers/VenueProvider';

export type NoticeKind = 'fees' | 'erasure' | 'chargesOff' | 'cards' | 'deposits';
export const NOTICE_KINDS: readonly NoticeKind[] = ['fees', 'erasure', 'chargesOff', 'cards', 'deposits'];

/** What a notice holds now (or held when it was dismissed). */
export interface NoticeSnapshot {
  ids: string[];
  count: number;
  text?: string;
}

/**
 * Ids are kept as their first 8 characters (they are UUIDs), so a notice of up to 120 items stays
 * under SecureStore's 2 KB value limit. Past that the oldest drop off, and one of those coming back
 * would show the notice again, which errs on the side of showing.
 */
const ID_PREFIX = 8;
const MAX_IDS = 120;
const short = (id: string) => id.slice(0, ID_PREFIX);

/** True when everything the notice holds now was already in it when it was dismissed. */
export function snapshotCovered(dismissed: NoticeSnapshot | null | undefined, current: NoticeSnapshot): boolean {
  if (!dismissed) return false;
  const seen = new Set(dismissed.ids.map(short));
  return (
    current.ids.every((id) => seen.has(short(id))) &&
    current.count <= dismissed.count &&
    (current.text ?? '') === (dismissed.text ?? '')
  );
}

// The snapshot of each notice, built the same way for the card and for the badge.

export function feesNotice(data: { count: number; items: readonly { visit_id: string }[] } | null | undefined): NoticeSnapshot | null {
  if (!data || data.count <= 0 || data.items.length === 0) return null;
  return { ids: data.items.map((f) => f.visit_id), count: data.count };
}

export function depositsNotice(
  data: { count?: number; items: readonly { booking_id: string }[] } | null | undefined,
): NoticeSnapshot | null {
  if (!data || data.items.length === 0) return null;
  return { ids: data.items.map((d) => d.booking_id), count: data.count || data.items.length };
}

export function erasureNotice(requests: readonly { id: string }[] | null | undefined): NoticeSnapshot | null {
  if (!requests || requests.length === 0) return null;
  return { ids: requests.map((r) => r.id), count: requests.length };
}

export function cardsNotice(waiting: { available: boolean; count: number }): NoticeSnapshot | null {
  if (!waiting.available || waiting.count <= 0) return null;
  return { ids: [], count: waiting.count };
}

export function chargesOffNotice(warning: { title: string | null } | null | undefined): NoticeSnapshot | null {
  if (!warning) return null;
  return { ids: [], count: 1, text: warning.title ?? '' };
}

// The store: read once per person and business, shared by every card and the badge.

type Dismissals = Partial<Record<NoticeKind, NoticeSnapshot>>;

const cache = new Map<string, Dismissals>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const EMPTY: Dismissals = Object.freeze({});

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function storageKey(scope: string, kind: NoticeKind): string {
  return `resneo_dismissed_notice_v1_${scope.replace(/[^A-Za-z0-9._-]/g, '_')}_${kind}`;
}

function parse(raw: string | null): NoticeSnapshot | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<NoticeSnapshot>;
    if (!Array.isArray(v.ids) || typeof v.count !== 'number') return null;
    return { ids: v.ids.filter((x): x is string => typeof x === 'string'), count: v.count, text: typeof v.text === 'string' ? v.text : undefined };
  } catch {
    return null;
  }
}

function load(scope: string) {
  if (cache.has(scope) || loading.has(scope)) return;
  loading.add(scope);
  void Promise.all(
    NOTICE_KINDS.map(async (kind) => [kind, parse(await SecureStore.getItemAsync(storageKey(scope, kind)).catch(() => null))] as const),
  ).then((entries) => {
    const next: Dismissals = {};
    for (const [kind, snap] of entries) if (snap) next[kind] = snap;
    loading.delete(scope);
    cache.set(scope, next);
    emit();
  });
}

function write(scope: string, kind: NoticeKind, snap: NoticeSnapshot | null) {
  const current = cache.get(scope) ?? {};
  const next: Dismissals = { ...current };
  if (snap) next[kind] = snap;
  else delete next[kind];
  cache.set(scope, next);
  emit();
  const key = storageKey(scope, kind);
  void (snap ? SecureStore.setItemAsync(key, JSON.stringify(snap)) : SecureStore.deleteItemAsync(key)).catch(() => undefined);
}

/** This person's dismissals at this business, and the two things to do with them. */
export function useDismissedNotices(): {
  /** Loaded from the phone; until then nothing counts as dismissed. */
  ready: boolean;
  isDismissed: (kind: NoticeKind, current: NoticeSnapshot | null) => boolean;
  dismiss: (kind: NoticeKind, current: NoticeSnapshot) => void;
  /** Forget a dismissal (the notice emptied), so the next thing to arrive shows. */
  forget: (kind: NoticeKind) => void;
} {
  const venueId = useOptionalVenueContext()?.venue?.id ?? 'none';
  const scope = `${keyScope(null) ?? 'signed-out'}:${venueId}`;
  useEffect(() => load(scope), [scope]);
  const dismissals = useSyncExternalStore(subscribe, () => cache.get(scope) ?? EMPTY);
  const ready = cache.has(scope);
  const isDismissed = useCallback(
    (kind: NoticeKind, current: NoticeSnapshot | null) => !!current && snapshotCovered(dismissals[kind], current),
    [dismissals],
  );
  const dismiss = useCallback(
    (kind: NoticeKind, current: NoticeSnapshot) =>
      write(scope, kind, { ids: current.ids.map(short).slice(-MAX_IDS), count: current.count, text: current.text }),
    [scope],
  );
  const forget = useCallback(
    (kind: NoticeKind) => {
      if (dismissals[kind]) write(scope, kind, null);
    },
    [scope, dismissals],
  );
  return { ready, isDismissed, dismiss, forget };
}

/** Test seam: start each test with nothing loaded. */
export function __resetDismissedNoticesForTests(): void {
  cache.clear();
  loading.clear();
}

/** One card's notice: whether it is hidden, and its Dismiss. `now` is null when the card has nothing. */
export function useNotice(kind: NoticeKind, now: NoticeSnapshot | null): { hidden: boolean; dismiss: () => void } {
  const { isDismissed, dismiss } = useDismissedNotices();
  return {
    hidden: isDismissed(kind, now),
    dismiss: () => {
      if (now) dismiss(kind, now);
    },
  };
}
