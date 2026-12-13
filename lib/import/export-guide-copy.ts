/**
 * Copy for "Where to find your export" on the Upload step (import review U8). The web keeps the
 * same words in `src/lib/import/export-guide-copy.ts`; change both together.
 *
 * Names no other booking system (owner decision 2026-12-11; product screens never name a
 * competitor). No em-dashes.
 */

export const EXPORT_GUIDE_TITLE = 'Where to find your export';

export const EXPORT_GUIDE_INTRO =
  'Every booking system can export your data. The buttons have different names, so here is what to look for.';

export const EXPORT_GUIDE_CLIENT_STEPS = [
  'Open the Clients or Customers page in your old system.',
  'Look for a button called Export, Download or Options.',
  'Choose CSV or Excel, and save the file.',
] as const;

export const EXPORT_GUIDE_APPOINTMENT_STEPS = [
  'Look under Reports for a list of appointments or bookings.',
  'Set the dates to cover your history and every booking still to come.',
  'Export it as CSV or Excel, and save the file.',
] as const;

export const EXPORT_GUIDE_NOTES = [
  'Your service list helps too, if your old system exports one: your services are then set up with their lengths, prices and development time.',
  "Can't find it? Ask your old system's support team for an export of your clients and appointments.",
  'Leaving that system? Export before your account ends, as you may lose access after that.',
] as const;

/** Format "9 Dec" or "9 Dec 2025" (other years) for the repeat-upload line. */
export function earlierUploadDate(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** The line under a file that was uploaded before (review B6). */
export function earlierUploadMessage(
  earlier: { uploaded_at: string; imported_at: string | null },
  now: Date = new Date(),
): string {
  if (earlier.imported_at) {
    return `You imported this exact file on ${earlierUploadDate(earlier.imported_at, now)}. You may not need to import it again.`;
  }
  return `You uploaded this exact file to another import on ${earlierUploadDate(earlier.uploaded_at, now)}.`;
}
