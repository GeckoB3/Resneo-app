import { useMemo } from 'react';

import { visitDayChain } from '@/lib/booking/keep-days';
import type { ServiceChainSegmentParam } from '@/lib/booking/service-chain';
import type { StoredPersonChoice } from '@/lib/booking/visit-people';
import { useVisitMonthDays } from '@/lib/queries/useVisitMonthDays';

/**
 * The month's green days for the staff booking form (web PB-7, 13 Dec 2026). The month route knows
 * one person and one length, so for a visit with a person per service each green day is asked
 * about the whole visit too, and only the days with a time stay green. Anything else keeps the
 * month's own answer. Null until the month (and any check) has loaded.
 */
export function useVisitMonthFilter(p: {
  venueId: string | null | undefined;
  practitionerId: string | null;
  chain: ServiceChainSegmentParam[] | null;
  perServiceActive: boolean;
  people: StoredPersonChoice[] | null;
  monthDates: readonly string[] | undefined;
  today: string;
  source?: 'phone' | 'walk-in' | null;
  enabled: boolean;
}): { monthDays: readonly string[] | null; checking: boolean } {
  const visitChain = useMemo(
    () => visitDayChain(p.chain, p.perServiceActive, p.people),
    [p.chain, p.perServiceActive, p.people],
  );
  const { monthDates, today } = p;
  const future = useMemo(() => (monthDates ? monthDates.filter((d) => d >= today).sort() : null), [monthDates, today]);
  const check = useVisitMonthDays({
    venueId: p.venueId,
    practitionerId: p.practitionerId,
    chain: visitChain,
    dates: future,
    source: p.source ?? null,
    enabled: p.enabled && visitChain !== null,
  });
  if (!monthDates) return { monthDays: null, checking: false };
  if (visitChain === null || check.isError) return { monthDays: monthDates, checking: false };
  return { monthDays: check.data ?? null, checking: check.isLoading || check.isFetching };
}
