/**
 * A time already known for a booking (a slot tapped on the calendar, or the time of a booking whose
 * services are being changed), held against the day's times: is it free, and if not, why not, in
 * words staff would use (UX audit AD-2, AD-7).
 */
import { formatBookingTime, timeToMinutes } from '@/lib/booking/booking-format';
import type { AppointmentSlot } from '@/types/appointment-availability';

export type TappedTimeVerdict =
  | { kind: 'free'; slot: AppointmentSlot }
  /** Earlier today. */
  | { kind: 'past' }
  /** Free, but sooner than the notice the service asks for. */
  | { kind: 'notice'; hours: number }
  /** Free, but the service is not booked for the same day. */
  | { kind: 'same_day' }
  /** A booking rule rules the whole date out; the server's words. */
  | { kind: 'rule'; reason: string }
  /** Something is in the way, or it is not one of the times offered. The server knows what. */
  | { kind: 'taken' };

export type DayTimes = {
  /** Every time the server offers for the day. */
  slots: readonly AppointmentSlot[];
  /** Those the list shows: not past, and outside the notice the service asks for. */
  visibleSlots: readonly AppointmentSlot[];
  isToday: boolean;
  /** Minutes since midnight at the business. */
  nowMinutes: number;
  /** Hours of notice in force for this booking (none for a walk-in). */
  noticeHours: number;
  /** False when the service is not booked for the same day (never for a walk-in). */
  allowSameDay: boolean;
  unavailableReason: string | null;
};

const at = (slots: readonly AppointmentSlot[], time: string) =>
  slots.find((slot) => slot.start_time.slice(0, 5) === time.slice(0, 5));

export function tappedTimeVerdict(time: string, day: DayTimes): TappedTimeVerdict {
  const slot = at(day.visibleSlots, time);
  if (slot) return { kind: 'free', slot };
  if (day.isToday && timeToMinutes(time) < day.nowMinutes) return { kind: 'past' };
  if (at(day.slots, time) && day.isToday) {
    return day.allowSameDay ? { kind: 'notice', hours: day.noticeHours } : { kind: 'same_day' };
  }
  if (day.unavailableReason) return { kind: 'rule', reason: withoutOverrideHint(day.unavailableReason) };
  return { kind: 'taken' };
}

/** The server points at the tick box on the first step; the time step has its own button for it. */
export function withoutOverrideHint(reason: string): string {
  return reason.replace(/\s*To book it anyway, tick .*$/s, '').trim();
}

/** The engine's reason for a service asked for too soon; a walk-in is never held to it. */
export const NOTICE_WARNING = 'Past minimum notice window';

/** The engine's reasons (web `appointment-engine.ts`) as a sentence about this person. */
export function plainWarning(warning: string, person: string | null, service: string): string {
  const who = person?.trim() || 'This person';
  switch (warning) {
    case 'Conflicts with another booking':
      return `${who} has another booking then.`;
    case 'Conflicts with a break':
      return `${who} is on a break then.`;
    case 'Staff on leave this day':
      return `${who} is on leave that day.`;
    case 'Staff is on leave at this time':
      return `${who} is on leave then.`;
    case 'Staff not working this day':
      return `${who} is not working that day.`;
    case 'Outside working hours':
      return `It is outside ${who === 'This person' ? 'their' : `${who}’s`} working hours.`;
    case 'Outside opening hours':
      return 'It is outside your opening hours.';
    case 'Outside service availability hours':
      return `${service} is not offered at that time.`;
    case 'Overlaps a scheduled class or event':
      return `${who} has a class or event then.`;
    case 'Overlaps a resource booking':
      return `${who} has a resource booking then.`;
    case 'Blocked time':
      return `${who} has that time blocked out.`;
    case NOTICE_WARNING:
      return `${service} needs more notice than that.`;
    default:
      return /[.!?]$/.test(warning) ? warning : `${warning}.`;
  }
}

const hoursLabel = (hours: number) => (hours === 1 ? '1 hour’s' : `${hours} hours’`);

/** What the time step says about a time that cannot be chosen, before the server has been asked why. */
export function verdictWords(
  verdict: Exclude<TappedTimeVerdict, { kind: 'free' }>,
  { time, person, service }: { time: string; person: string | null; service: string },
): { title: string; reason: string | null } {
  const clock = formatBookingTime(time);
  switch (verdict.kind) {
    case 'past':
      return { title: `${clock} has already passed`, reason: 'Choose a later time below.' };
    case 'notice':
      return {
        title: `${clock} is too soon`,
        reason: `${service} needs ${hoursLabel(verdict.hours)} notice.`,
      };
    case 'same_day':
      return { title: `${clock} is not available`, reason: `${service} is not booked for the same day.` };
    case 'rule':
      return { title: `${clock} is not available`, reason: verdict.reason };
    case 'taken':
      return { title: person ? `${clock} is not free with ${person}` : `Nobody is free at ${clock}`, reason: null };
  }
}

/** Nothing in the way, yet not offered: it falls between the times the business starts bookings. */
export const NOT_A_START_TIME = 'It is not one of your usual start times.';
