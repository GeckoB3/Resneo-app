/**
 * What the step bar shows for each step (import review 14.3, U2; mockup row 2): steps before the
 * open one are done, and once an import has started every step before Import is locked. The web
 * keeps the same rule in `src/lib/import/step-states.ts`.
 */

import type { ImportStepKey } from '@/lib/import/session-status';

export const IMPORT_STEP_KEYS: readonly ImportStepKey[] = ['upload', 'map', 'review', 'references', 'validate', 'importing'];

export type ImportStepState = 'done' | 'current' | 'todo' | 'locked';

export function importStepStates(current: ImportStepKey | null, locked: boolean): Record<ImportStepKey, ImportStepState> {
  const at = current ? IMPORT_STEP_KEYS.indexOf(current) : -1;
  const out = {} as Record<ImportStepKey, ImportStepState>;
  IMPORT_STEP_KEYS.forEach((key, i) => {
    if (key === current) out[key] = 'current';
    else if (locked) out[key] = key === 'importing' ? 'todo' : 'locked';
    else out[key] = i < at ? 'done' : 'todo';
  });
  return out;
}

/** The line under the step bar once the earlier steps are locked. */
export const IMPORT_STEPS_LOCKED_NOTE =
  'This import has started, so its earlier steps are read only. To change something, undo the import and start a new one.';
