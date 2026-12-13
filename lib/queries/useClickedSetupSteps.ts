import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { isSuggestionSetupStepKey } from '@/components/today/setup-checklist-steps';
import { apiFetch } from '@/lib/api/client';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { SetupStatus } from '@/lib/queries/useSetupStatus';

/**
 * Which of the checklist's three suggestion rows ("Customise your booking page", "Review
 * communications settings", "Import your clients and appointments") have been tapped through.
 *
 * The server keeps them since 2 Dec 2026 (web FR-15): `setup_checklist_clicked_keys` on the setup
 * status, and `POST /api/venue/setup-checklist-clicked { step_key }`, so a tap holds on every device
 * and after signing out. They used to live on this device only (expo-secure-store, below). On the
 * first status from a server that keeps them, any keys still stored here are sent up once and the
 * stored copy removed.
 *
 * An older web sends no `setup_checklist_clicked_keys` and answers the POST with 404: the app then
 * keeps using the device store, as it did before, and never shows an error for it.
 */

function storageKey(venueId: string): string {
  return `resneo_setup_checklist_clicked_${venueId}`;
}

// ─── The device store (older servers, and the one-off upload) ─────────────────

/** Live set per venue, shared across subscribers so a tap updates every card. */
const clickedByVenue = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();
/** Venues whose stored value has been hydrated (so we read SecureStore once). */
const hydrated = new Set<string>();
/** Venues whose stored keys have been offered to the server in this launch. */
const uploaded = new Set<string>();

const EMPTY: ReadonlySet<string> = new Set();

function notify(): void {
  for (const listener of listeners) listener();
}

function parseStepKeys(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function readClickedSteps(venueId: string): Promise<string[]> {
  // Web preview is in-memory only (per project rules) — no persistence there.
  if (Platform.OS === 'web') return [];
  try {
    return parseStepKeys(await SecureStore.getItemAsync(storageKey(venueId)));
  } catch {
    return [];
  }
}

async function writeClickedSteps(venueId: string, keys: readonly string[]): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(storageKey(venueId), JSON.stringify([...keys]));
  } catch {
    // Best-effort: a persistence failure only means the prompt reappears.
  }
}

async function clearClickedSteps(venueId: string): Promise<void> {
  clickedByVenue.delete(venueId);
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(storageKey(venueId));
  } catch {
    // Best-effort: the keys are offered again next launch, and the server ignores repeats.
  }
}

/** Record a tap on this device only (an older server that does not keep them). */
export function markSetupStepClicked(venueId: string, stepKey: string): void {
  const next = new Set(clickedByVenue.get(venueId) ?? EMPTY);
  if (next.has(stepKey)) return;
  next.add(stepKey);
  clickedByVenue.set(venueId, next);
  notify();
  void writeClickedSteps(venueId, [...next]);
}

/** The taps stored on this device for `venueId`. */
export function useClickedSetupSteps(venueId: string | null | undefined): ReadonlySet<string> {
  const [, forceRender] = useState(0);

  useEffect(() => {
    const listener = () => forceRender((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // Hydrate once per venue. Guarded by `hydrated` so remounts don't re-read, and
  // so a tap recorded before hydration finishes is never clobbered.
  useEffect(() => {
    if (!venueId || hydrated.has(venueId)) return;
    let cancelled = false;
    void (async () => {
      const stored = await readClickedSteps(venueId);
      if (cancelled) return;
      hydrated.add(venueId);
      if (stored.length === 0) return;
      const merged = new Set(clickedByVenue.get(venueId) ?? EMPTY);
      for (const key of stored) merged.add(key);
      clickedByVenue.set(venueId, merged);
      notify();
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId]);

  if (!venueId) return EMPTY;
  return clickedByVenue.get(venueId) ?? EMPTY;
}

// ─── The server's record ─────────────────────────────────────────────────────

/** POST one tap. Never throws: a failure (404 on an older web included) only shows the row again. */
async function postClicked(accessToken: string | null, stepKey: string): Promise<boolean> {
  if (!accessToken) return false;
  try {
    await apiFetch<unknown>('/api/venue/setup-checklist-clicked', {
      accessToken,
      method: 'POST',
      body: JSON.stringify({ step_key: stepKey }),
    });
    return true;
  } catch {
    return false;
  }
}

export interface SetupChecklistClicks {
  clicked: ReadonlySet<string>;
  markClicked: (stepKey: string) => void;
}

/**
 * The suggestion rows tapped through, and a way to record one. Reads the server's list when it
 * sends one, plus taps made in this session; otherwise the device store.
 */
export function useSetupChecklistClicks(
  status: Pick<SetupStatus, 'setup_checklist_clicked_keys'> | undefined,
  venueId: string | null | undefined,
): SetupChecklistClicks {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const deviceClicked = useClickedSetupSteps(venueId);
  /** Taps (and carried-over device keys) not yet in the server's list. */
  const [pending, setPending] = useState<readonly string[]>([]);

  const rawServerKeys = status?.setup_checklist_clicked_keys;
  const serverKeys = useMemo(
    () => (Array.isArray(rawServerKeys) ? rawServerKeys.filter(isSuggestionSetupStepKey) : null),
    [rawServerKeys],
  );
  const serverKeeps = serverKeys !== null;

  // Send this device's stored taps up once, then forget them here.
  useEffect(() => {
    if (!serverKeys || !venueId || uploaded.has(venueId)) return;
    uploaded.add(venueId);
    void (async () => {
      const stored = (await readClickedSteps(venueId)).filter(isSuggestionSetupStepKey);
      const carried = stored.filter((key) => !serverKeys.includes(key));
      if (carried.length === 0) {
        if (stored.length > 0) await clearClickedSteps(venueId);
        return;
      }
      setPending((prev) => [...new Set([...prev, ...carried])]);
      const saved = await Promise.all(carried.map((key) => postClicked(accessToken, key)));
      // Anything not saved stays on this device and is offered again next launch.
      if (saved.every(Boolean)) {
        await clearClickedSteps(venueId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      }
    })();
  }, [serverKeys, venueId, accessToken, queryClient]);

  const clicked = useMemo<ReadonlySet<string>>(
    () => (serverKeys ? new Set([...serverKeys, ...pending]) : deviceClicked),
    [serverKeys, pending, deviceClicked],
  );

  const markClicked = useCallback(
    (stepKey: string) => {
      if (!isSuggestionSetupStepKey(stepKey)) return;
      if (!serverKeeps) {
        if (venueId) markSetupStepClicked(venueId, stepKey);
        return;
      }
      setPending((prev) => (prev.includes(stepKey) ? prev : [...prev, stepKey]));
      void postClicked(accessToken, stepKey).then((ok) => {
        if (ok) void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      });
    },
    [serverKeeps, venueId, accessToken, queryClient],
  );

  return { clicked, markClicked };
}

/** Test seam: drop all in-memory state so suites start clean. */
export function __resetClickedSetupStepsForTests(): void {
  clickedByVenue.clear();
  hydrated.clear();
  listeners.clear();
  uploaded.clear();
}
