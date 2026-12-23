import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AppModeChoice } from '@/lib/mode/app-mode-store';

/**
 * The side of the app this login was last CONFIRMED on (AP-3, 23 Dec 2026).
 *
 * The staff check needs the server. When it cannot be made (no signal, or a fault on our side) the
 * app falls back to the staff side, which is right for a salon and wrong for a client, who was shown
 * an empty business calendar. This remembers the answer from last time so the fallback can use it.
 *
 * Not the same as `app-mode-store`, which holds a side somebody CHOSE and always wins. This one is
 * only ever a stand-in for an answer we could not get, and a real answer replaces it.
 *
 * It belongs to one login: kept with the user id, ignored for anyone else, deleted on sign-out.
 */
const KEY = 'resneo_last_side_v1';

export type LastSide = {
  side: AppModeChoice;
  /** They had another side to switch to. False for a confirmed client, who has no staff side. */
  canSwitch: boolean;
};

type Stored = LastSide & { userId: string };

let stored: Stored | null = null;
let loaded = false;
let loading: Promise<void> | null = null;
/** From AuthProvider; undefined until it has said who, if anyone, is signed in. */
let currentUserId: string | null | undefined;

const listeners = new Set<() => void>();
let current: LastSide | null = null;

/** Work out the answer for whoever is signed in, keeping the same object while it is unchanged. */
function settle(): void {
  const next = loaded && stored && stored.userId === currentUserId ? stored : null;
  if (next === current) return;
  current = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeLastSide(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The signed-in person's last confirmed side, or null when there is none to go on. */
export function getLastSide(): LastSide | null {
  return current;
}

export function isLastSideLoaded(): boolean {
  return loaded;
}

/** Read it from the phone, once per run. Never throws. */
export function loadLastSide(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      let value: Stored | null = null;
      if (Platform.OS !== 'web') {
        try {
          const raw = await SecureStore.getItemAsync(KEY);
          const parsed = raw ? (JSON.parse(raw) as Partial<Stored> | null) : null;
          if (parsed && typeof parsed.userId === 'string' && (parsed.side === 'staff' || parsed.side === 'customer')) {
            value = { userId: parsed.userId, side: parsed.side, canSwitch: parsed.canSwitch !== false };
          }
        } catch {
          // Unreadable is the same as never saved: the fallback stays the staff side.
        }
      }
      // An answer confirmed (or a sign-out) while this was reading is newer than what was on disk.
      if (!loaded) stored = value;
      loaded = true;
      settle();
    })();
  }
  return loading;
}

/** Keep a side the server has just confirmed for the signed-in person. */
export function rememberLastSide({ side, canSwitch }: LastSide): void {
  if (!currentUserId) return;
  if (loaded && stored?.userId === currentUserId && stored.side === side && stored.canSwitch === canSwitch) return;
  stored = { userId: currentUserId, side, canSwitch };
  loaded = true;
  settle();
  if (Platform.OS === 'web') return;
  void SecureStore.setItemAsync(KEY, JSON.stringify(stored)).catch(() => {
    // Only a stand-in for a day with no signal; the next confirmed answer writes it again.
  });
}

/** AuthProvider says who is signed in. Nobody: forget it, so the next person inherits nothing. */
export function syncLastSideUser(userId: string | null): void {
  currentUserId = userId;
  if (!userId) {
    stored = null;
    loaded = true;
    if (Platform.OS !== 'web') void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  }
  settle();
}

/** Test seam: forget everything, as a fresh launch does. */
export function resetLastSideForTests(): void {
  stored = null;
  loaded = false;
  loading = null;
  currentUserId = undefined;
  current = null;
  listeners.clear();
}
