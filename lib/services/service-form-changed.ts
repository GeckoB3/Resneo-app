import type { ServiceFormValues } from '@/lib/services/service-form';

/**
 * Values the form keeps for itself: what it opened with, which option card is open, an error line.
 * None of them is something a person typed.
 */
const NOT_TYPED = [
  'urlError',
  'expandedVariantKey',
  'initialBookingStartKey',
  'initialProcessingKey',
  'processingFitDuration',
  'initialDurationMinutes',
  'initialCustomKey',
] as const satisfies readonly (keyof ServiceFormValues)[];

/**
 * What the service form holds as one string, for "has anything changed since it opened": closing it
 * asks first when it has (UX audit AS-3). Calendars compare in any order, so ticking one off and on
 * again is no change.
 */
export function serviceFormKey(values: ServiceFormValues): string {
  const typed: Record<string, unknown> = {};
  for (const key of Object.keys(values).sort() as (keyof ServiceFormValues)[]) {
    if ((NOT_TYPED as readonly string[]).includes(key)) continue;
    typed[key] = key === 'practitionerIds' ? [...values.practitionerIds].sort() : values[key];
  }
  return JSON.stringify(typed);
}
