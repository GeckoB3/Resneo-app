import { useSyncExternalStore } from 'react';

/**
 * Whether our server answered the last time it was asked.
 *
 * The phone's own "connected" (`useIsOffline`) only means it has joined a network: a salon whose
 * broadband is down is still on its Wi-Fi. `apiFetch` records here what actually happened. Any
 * answer counts as reached, a refusal or a fault included; only no answer at all does not.
 *
 * One lost request says nothing certain, so this is only for deciding what to show when there is
 * nothing else to show (the saved diary). It holds no payment and no change back.
 */
let reached: boolean | null = null;
const listeners = new Set<() => void>();

export function recordServerReach(next: boolean): void {
  if (reached === next) return;
  reached = next;
  for (const listener of [...listeners]) listener();
}

/** Null until the first request of this run has finished. */
export function getServerReach(): boolean | null {
  return reached;
}

export function subscribeServerReach(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useServerReach(): boolean | null {
  return useSyncExternalStore(subscribeServerReach, getServerReach, getServerReach);
}

export function resetServerReachForTests(): void {
  reached = null;
  listeners.clear();
}
