/**
 * A visit laid out by the app from a start time: each service with its options, add-ons and staff
 * length, one after another (web's `buildChainFromStart`). Used for one service too, where the chain
 * is what the availability check is asked about. A visit the server planned uses its own plan
 * instead (`segmentsFromVisitPlan`).
 */
import { multiServiceSegmentCharge } from '@/lib/booking/appointment-online-charge';
import {
  recomputeMultiServiceChain,
  segmentProcessing,
  type MultiServiceSegment,
} from '@/lib/booking/multi-service-chain';
import { layVisitSegments, type VisitPlanAsk } from '@/lib/booking/visit-plan';

export type ChainPerson = { id: string; name: string; venueId?: string | null };

function segmentFor(ask: VisitPlanAsk, person: ChainPerson, startTime: string): MultiServiceSegment {
  const { option, variant, addonIds, durationOverride } = ask;
  // Two lengths, because they genuinely differ. `naturalDuration` is what the server works out for
  // itself: catalogue (or option) length plus add-on minutes. The working length is staff's own when
  // they set one; it is sent per segment (`segmentCustomDurationMinutes`).
  const naturalBase = variant?.duration_minutes ?? option.durationMinutes;
  const base = durationOverride ?? naturalBase;
  const chosen = (option.addonGroups ?? []).flatMap((g) => g.addons).filter((a) => addonIds.includes(a.id));
  const addonMinutes = chosen.reduce((sum, a) => sum + a.additional_duration_minutes, 0);
  const addonPence = chosen.reduce((sum, a) => sum + a.additional_price_pence, 0);
  const pricePence = (variant?.price_pence ?? option.pricePence) ?? null;
  return {
    serviceId: option.serviceId,
    serviceName: option.serviceName,
    serviceVariantId: variant?.id ?? null,
    practitionerId: person.id,
    practitionerName: person.name,
    ...(person.venueId ? { venueId: person.venueId } : {}),
    startTime,
    durationMinutes: base + addonMinutes,
    naturalDurationMinutes: naturalBase + addonMinutes,
    // The server checks each start as the previous end plus its real buffer, so every segment
    // carries its true one (the option's wins), never a made-up 0.
    bufferMinutes: variant?.buffer_minutes ?? option.buffer_minutes ?? 0,
    // The wait after this service (processing past its end, web #185): the next segment starts
    // behind it and the buffer, so it is resolved at the length this segment books at.
    ...segmentProcessing({
      service: { durationMinutes: option.durationMinutes, processingTimeBlocks: option.processing_time_blocks },
      variant,
      segmentDurationMinutes: base + addonMinutes,
    }),
    pricePence,
    addonIds: addonIds.length ? [...addonIds] : undefined,
    addonTotalPence: addonPence,
    addonTotalMinutes: addonMinutes,
    addonNames: chosen.map((a) => a.name),
    // Resolved per segment so the confirm step can total the visit. Add-on price is excluded from a
    // deposit and rolled into a full payment, matching the server's
    // `resolveAppointmentServiceOnlineChargeWithAddons`; a percentage no-show fee includes it.
    ...multiServiceSegmentCharge(
      {
        price_pence: pricePence,
        deposit_pence: variant?.deposit_pence ?? option.depositPence,
        payment_requirement: option.paymentRequirement,
        card_hold_fee_percent: option.cardHoldFeePercent,
      },
      addonPence,
    ),
  };
}

export function buildVisitChain({
  asks,
  startTime,
  personFor,
  acrossPeople,
}: {
  asks: readonly VisitPlanAsk[];
  /** HH:mm[:ss] */
  startTime: string;
  personFor: (index: number) => ChainPerson;
  /**
   * A person per service: each starts once the client is free, and after its person's buffer when
   * that person already had one (split-visit plan 7.1). Otherwise back to back, as always.
   */
  acrossPeople: boolean;
}): MultiServiceSegment[] {
  const start = startTime.slice(0, 5);
  const segments = asks.map((ask, index) => segmentFor(ask, personFor(index), start));
  return acrossPeople ? layVisitSegments(segments, start) : recomputeMultiServiceChain(segments, start);
}

/** Minutes a service books at, add-ons included, and the gaps after it: the chain's own arithmetic. */
export function visitAskLength(ask: VisitPlanAsk) {
  const { durationMinutes, bufferMinutes, processingTailMinutes } = segmentFor(ask, { id: '', name: '' }, '00:00');
  return { durationMinutes, bufferMinutes, processingTailMinutes };
}
