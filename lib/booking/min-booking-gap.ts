// GENERATED from the web's src/lib/booking/min-booking-gap.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates min-booking-gap.sha256
// here, which min-booking-gap.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * "Avoid short gaps" (Docs/avoid-short-gaps-plan.md): the setting's choices and words, shared by
 * Settings, Booking settings, Manage collective, Settings and the summaries. Client-safe: the server
 * lookup that knows about collectives is `min-booking-gap-server.ts`. The app's Booking settings and
 * Manage collective screens read the same sentences: its `lib/booking/min-booking-gap.ts` is generated
 * from this file by `npm run copy:shared` (scripts/copy-shared.mjs), so it imports nothing. Edit
 * here, then run it.
 */

/** The choices, in minutes: 0 is Off. */
export const MIN_BOOKING_GAP_OPTIONS = [0, 15, 30, 45, 60] as const;
export type MinBookingGapMinutes = (typeof MIN_BOOKING_GAP_OPTIONS)[number];

/** The business's minutes, 0 when Off or not set. */
export function parseMinBookingGap(flags: { min_booking_gap?: { minutes?: number } | null } | null | undefined): MinBookingGapMinutes {
  const minutes = flags?.min_booking_gap?.minutes ?? 0;
  return (MIN_BOOKING_GAP_OPTIONS as readonly number[]).includes(minutes) ? (minutes as MinBookingGapMinutes) : 0;
}

export const MIN_BOOKING_GAP_TITLE = 'Avoid short gaps';
export const MIN_BOOKING_GAP_DESCRIPTION =
  'Online bookings either fit right next to another appointment or leave at least this much free time, so clients can’t leave gaps too short to fill. It never adds time between appointments, and bookings your team makes aren’t limited.';

/** "Off", "15 minutes", ..., "1 hour". */
export function minBookingGapLabel(minutes: number): string {
  if (!minutes) return 'Off';
  if (minutes === 60) return '1 hour';
  return `${minutes} minutes`;
}

/** The same, short enough for a five-way switch on a phone: "Off", "15 min", ..., "1 hr". */
export function minBookingGapShortLabel(minutes: number): string {
  if (!minutes) return 'Off';
  if (minutes === 60) return '1 hr';
  return `${minutes} min`;
}

/** One line for summaries: "Avoid short gaps: 30 minutes" or "Avoid short gaps: off". */
export function minBookingGapSummary(minutes: number): string {
  return `${MIN_BOOKING_GAP_TITLE}: ${minutes ? minBookingGapLabel(minutes) : 'off'}`;
}
