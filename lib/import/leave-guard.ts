/**
 * What to finish before leaving an import step (review U6, U7): the step registers a save, and the step
 * bar, Back and Continue run it before moving on. False keeps the owner on the step, which says what was
 * not saved. Kept identical in the web and the app (`lib/import/leave-guard.ts`).
 */
type Guard = () => Promise<boolean>;

let guard: Guard | null = null;

/** Registers the step's save; the returned function takes it off again. */
export function setImportLeaveGuard(next: Guard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

export function hasImportLeaveGuard(): boolean {
  return guard !== null;
}

export async function readyToLeaveImportStep(): Promise<boolean> {
  return guard ? guard() : true;
}
