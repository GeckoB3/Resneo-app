/**
 * Cancelled appointments on the Appointments tab (UX review DD-17, as the web's
 * `AppointmentsCancelledControls`). For a day Today called "3 appointments" the tab said "7 Total",
 * because cancellations sat among the live visits (found in the final check, 3 Dec 2026). Cancelled
 * lines are hidden until someone asks for them with "Show cancelled (4)", and Total counts the live
 * ones. Choosing the Cancelled status filter always shows them.
 */

export interface CancelledLines<T> {
  /** The rows to list: without cancelled ones unless they are shown. */
  visible: T[];
  /** Every row that is not cancelled, for the Total and the other tiles. */
  live: T[];
  cancelledCount: number;
}

const isCancelled = (row: { status: string }) => row.status === 'Cancelled';

export function splitCancelledLines<T extends { status: string }>(rows: readonly T[], show: boolean): CancelledLines<T> {
  const live = rows.filter((row) => !isCancelled(row));
  return { visible: show ? [...rows] : live, live, cancelledCount: rows.length - live.length };
}

/** "Show cancelled (4)" or "Hide cancelled". */
export function showCancelledLabel(shown: boolean, count: number): string {
  return shown ? 'Hide cancelled' : `Show cancelled (${count})`;
}
