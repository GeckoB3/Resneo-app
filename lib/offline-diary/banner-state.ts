import { useEffect, useSyncExternalStore } from 'react';

/**
 * While the saved offline diary is on screen it shows its own, fuller offline line ("Showing your
 * diary as it was at ..."), so the app-wide offline banner steps aside rather than saying the same
 * thing twice. A count, not a flag, so two mounts cannot leave it stuck.
 */
let showing = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): boolean {
  return showing > 0;
}

/** True while a saved offline diary (with its own banner) is on screen. */
export function useOfflineDiaryShowing(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Mark the saved diary as on screen for as long as the caller is mounted with `active`. */
export function useMarkOfflineDiaryShowing(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    showing += 1;
    emit();
    return () => {
      showing -= 1;
      emit();
    };
  }, [active]);
}
