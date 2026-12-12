/**
 * The line under a name whose match is decided (import review U4): what was chosen, in plain
 * words. The web words it the same (`src/lib/import/kept-match-line.ts`).
 */

export interface KeptMatchRef {
  id: string;
  raw_value: string;
  reference_type: string;
  booking_count?: number;
  resolution_action?: string | null;
  resolved_entity_id?: string | null;
  created_entity_id?: string | null;
}

/** Skipping a name that carries more appointments than this asks first. */
export const SKIP_CONFIRM_OVER = 10;

function appointments(n: number): string {
  return `${n.toLocaleString('en-GB')} ${n === 1 ? 'appointment' : 'appointments'}`;
}

export function keptMatchLine(ref: KeptMatchRef, entityName: string | null): { text: string; skipped: boolean } {
  const n = ref.booking_count ?? 0;
  if (ref.resolution_action === 'skip') {
    return { text: n > 0 ? `Skipped: ${appointments(n)} left out` : 'Skipped', skipped: true };
  }
  if (ref.resolution_action === 'create') {
    return { text: entityName ? `Added as new: ${entityName}` : 'Added as new', skipped: false };
  }
  return { text: entityName ? `Matched to ${entityName}` : 'Matched', skipped: false };
}

/** The question before skipping a name with many appointments (U4). */
export function skipConfirmCopy(ref: { raw_value: string; reference_type?: string; booking_count?: number }): {
  title: string;
  message: string;
  confirmLabel: string;
} {
  const n = ref.booking_count ?? 0;
  return {
    title: `Leave out ${appointments(n)}?`,
    message: `Every appointment ${ref.raw_value.trim() ? `for "${ref.raw_value}"` : `with no ${ref.reference_type === 'staff' ? 'staff member' : 'service name'}`} is left out of the import. You can change this until you approve the import.`,
    confirmLabel: 'Leave them out',
  };
}

export function needsSkipConfirm(ref: { booking_count?: number }): boolean {
  return (ref.booking_count ?? 0) > SKIP_CONFIRM_OVER;
}
