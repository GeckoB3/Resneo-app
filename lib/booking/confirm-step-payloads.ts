/**
 * The create bodies the staff confirm step sends (codebase health plan 5.4.5): one booking to
 * `useCreateBooking`, a visit to `useCreateMultiServiceBooking`. Pure. Moved verbatim from
 * `components/booking-wizard/ConfirmStep.tsx`, which works out the charge choices and hands them in;
 * `ConfirmStep.payloads.test.tsx` pins what each sends.
 */
import type { GuestDetails } from '@/components/booking-wizard/GuestDetailsStep';
import type { staffCardRequestFields } from '@/components/booking-wizard/staff-card-request';
import {
  buildMultiServicePayload,
  type BookingSource,
  type MultiServiceSegment,
} from '@/lib/booking/multi-service-chain';
import type { VisitBusinessPart } from '@/lib/booking/visit-plan';
import { normalizePhone } from '@/lib/phone/normalize';
import type { AppointmentSlot } from '@/types/appointment-availability';
import type {
  AppointmentCatalogAddon,
  AppointmentCatalogVariant,
  AppointmentServiceOption,
} from '@/types/appointment-catalog';

type CardFields = ReturnType<typeof staffCardRequestFields> | null;

export interface SingleCreatePayloadInput {
  date: string;
  slot: AppointmentSlot;
  first_name: string;
  last_name: string;
  guest: GuestDetails;
  phoneDefaultCountry: Parameters<typeof normalizePhone>[1];
  /** The slot's real practitioner for "Any available". */
  practitionerId: string;
  service: AppointmentServiceOption;
  variant: AppointmentCatalogVariant | null;
  addons: AppointmentCatalogAddon[];
  durationOverride: number | null;
  /** The trimmed "Comments or requests" text. */
  comment: string;
  cardFields: CardFields;
  /** A deposit is asked for (required, the service has one, not a walk-in). */
  depositSent: boolean;
  cancelIfUnpaid: boolean;
  returningGuest: boolean;
  overrideAvailability: boolean;
  source: BookingSource;
  ownerVenueId?: string | null;
  collectClientAddress: boolean;
}

/** The single-booking create body. */
export function singleCreatePayload({
  date,
  slot,
  first_name,
  last_name,
  guest,
  phoneDefaultCountry,
  practitionerId,
  service,
  variant,
  addons,
  durationOverride,
  comment,
  cardFields,
  depositSent,
  cancelIfUnpaid,
  returningGuest,
  overrideAvailability,
  source,
  ownerVenueId,
  collectClientAddress,
}: SingleCreatePayloadInput) {
  // At-home (`client_address`) services: thread the address collected in the
  // guest step, mirroring the web's `clientAddressPayloadFields`.
  const addressFields =
    collectClientAddress && guest.address_line1?.trim()
      ? {
          client_address_line1: guest.address_line1.trim(),
          ...(guest.address_line2?.trim() ? { client_address_line2: guest.address_line2.trim() } : {}),
          ...(guest.address_city?.trim() ? { client_address_city: guest.address_city.trim() } : {}),
          ...(guest.address_postcode?.trim()
            ? { client_address_postcode: guest.address_postcode.trim() }
            : {}),
        }
      : {};

  return {
    booking_date: date,
    booking_time: slot.start_time.slice(0, 5),
    party_size: 1,
    first_name,
    last_name,
    phone: normalizePhone(guest.phone, phoneDefaultCountry),
    email: guest.email.trim() || undefined,
    practitioner_id: practitionerId,
    appointment_service_id: service.serviceId,
    ...(variant ? { service_variant_id: variant.id } : {}),
    ...(addons.length ? { addons: addons.map((a) => ({ addon_id: a.id })) } : {}),
    ...(durationOverride != null ? { duration_minutes: durationOverride } : {}),
    ...(comment ? { dietary_notes: comment } : {}),
    // Staff "Require deposit": send when the service has a deposit and the toggle
    // is on (the web sends require_deposit under the same condition). Walk-ins
    // never charge a deposit. The card-hold toggle rides `require_card_hold`
    // (walk-ins included). Independent spreads rather than an either/or: a
    // single service only ever resolves to one of the two, but writing it as a
    // choice hid the second one from every caller that can carry both.
    ...(cardFields ?? {}),
    ...(depositSent ? { require_deposit: true, cancel_if_unpaid: cancelIfUnpaid } : {}),
    // Existing-contact / rebook → flag as a returning guest (web parity; metrics only).
    ...(returningGuest ? { returning_guest: true } : {}),
    // The picked client (web roles plan §5.6): joins the booking to them.
    ...(guest.guest_id ? { guest_id: guest.guest_id } : {}),
    ...(overrideAvailability ? { override_availability: true } : {}),
    source,
    ...(ownerVenueId ? { owner_venue_id: ownerVenueId } : {}),
    ...addressFields,
  };
}

export interface MultiCreatePayloadInput {
  venueId?: string | null;
  date: string;
  first_name: string;
  last_name: string;
  guest: GuestDetails;
  phoneDefaultCountry: Parameters<typeof normalizePhone>[1];
  comment: string;
  source: BookingSource;
  multiServiceSegments: MultiServiceSegment[] | null;
  /** A visit across businesses: each business's own choice. Null otherwise. */
  byBusiness: VisitBusinessPart[] | null;
  partTakesCards: (part: VisitBusinessPart) => boolean;
  depositByVenue: Record<string, boolean>;
  holdOn: (venueId: string) => boolean;
  requireDeposit: boolean;
  depositChoiceApplies: boolean;
  depositSent: boolean;
  cancelIfUnpaid: boolean;
  cardFields: CardFields;
  overrideAvailability: boolean;
  collectClientAddress: boolean;
}

/** The create-multi-service body from the chained segments. */
export function multiCreatePayload({
  venueId,
  date,
  first_name,
  last_name,
  guest,
  phoneDefaultCountry,
  comment,
  source,
  multiServiceSegments,
  byBusiness,
  partTakesCards,
  depositByVenue,
  holdOn,
  requireDeposit,
  depositChoiceApplies,
  depositSent,
  cancelIfUnpaid,
  cardFields,
  overrideAvailability,
  collectClientAddress,
}: MultiCreatePayloadInput) {
  return buildMultiServicePayload({
    venueId: venueId ?? '',
    bookingDate: date,
    contact: {
      first_name,
      last_name,
      phone: normalizePhone(guest.phone, phoneDefaultCountry),
      email: guest.email.trim() || undefined,
      dietary_notes: comment || undefined,
      guest_id: guest.guest_id,
    },
    source,
    segments: multiServiceSegments ?? [],
    // Both toggles' values used to be dropped here, so each was a silent
    // no-op on every chain. The hold is sent explicitly for a card-hold
    // entity: since web #187 an omitted `require_card_hold` means NO hold,
    // and the toggle defaults off to match.
    charges: byBusiness
      ? {
          // Every business says its own choice; nothing falls back to a single one.
          requireDeposit: false,
          requireCardHold: false,
          requireDepositByVenue: Object.fromEntries(
            byBusiness.map((p) => [p.venueId, partTakesCards(p) && p.depositPence > 0 && Boolean(depositByVenue[p.venueId])]),
          ),
          requireCardHoldByVenue: Object.fromEntries(
            byBusiness.map((p) => [p.venueId, partTakesCards(p) && p.holdPence > 0 && holdOn(p.venueId)]),
          ),
        }
      : {
          requireDeposit,
          ...(depositChoiceApplies && depositSent ? { cancelIfUnpaid } : {}),
          ...(cardFields
            ? {
                requireCardHold: cardFields.require_card_hold,
                ...(cardFields.use_card_on_file === false ? { useCardOnFile: false } : {}),
                ...(cardFields.cancel_if_no_card ? { cancelIfNoCard: true } : {}),
              }
            : {}),
        },
    overrideAvailability,
    address: collectClientAddress
      ? {
          client_address_line1: guest.address_line1,
          client_address_line2: guest.address_line2,
          client_address_city: guest.address_city,
          client_address_postcode: guest.address_postcode,
        }
      : null,
  });
}
