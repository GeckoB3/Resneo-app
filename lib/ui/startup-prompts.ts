import { useEffect, useSyncExternalStore } from 'react';

/**
 * One start-up prompt at a time (AP-11): the Tap to Pay introduction and the notifications sheet
 * each wait for the other rather than open together, the clash the review found at first sign-in.
 * Whoever asks first while nobody holds the turn gets it; the other gets it once it is let go.
 */
let holder: string | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getHolder(): string | null {
  return holder;
}

export function claimStartupPrompt(name: string): boolean {
  if (holder === null) {
    holder = name;
    emit();
  }
  return holder === name;
}

export function releaseStartupPrompt(name: string): void {
  if (holder !== name) return;
  holder = null;
  emit();
}

/** Test seam. */
export function __resetStartupPromptsForTests(): void {
  holder = null;
  emit();
}

/** True while `name` holds the turn. It asks while `wants` is true and lets go when it turns false. */
export function useStartupPromptTurn(name: string, wants: boolean): boolean {
  const current = useSyncExternalStore(subscribe, getHolder, getHolder);
  useEffect(() => {
    if (!wants) {
      releaseStartupPrompt(name);
      return;
    }
    // Ask now, and again whenever the turn is let go.
    if (current === null) claimStartupPrompt(name);
  }, [wants, current, name]);
  useEffect(() => () => releaseStartupPrompt(name), [name]);
  return wants && current === name;
}
