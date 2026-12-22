/**
 * The name of a booked service WITH the option the client chose: "Haircut – Short Hair".
 *
 * The app used to show the option in place of the service, so a list of haircuts read "Short Hair",
 * "Long Hair" with nothing to say what was booked (UX audit LV-3). Every place that names a booked
 * service goes through here, so they cannot disagree. The rule and the dash are the web's
 * (`expandedBookingOfferingLine`, `calendarBookingServiceDisplayLine`): the option is left off when
 * the service's own name already says it, and stands alone only when no service name is known.
 */
export function serviceWithOption(
  service: string | null | undefined,
  option: string | null | undefined,
): string | null {
  const base = service?.trim() ?? '';
  const chosen = option?.trim() ?? '';
  if (!base) return chosen || null;
  if (!chosen || base.toLowerCase().includes(chosen.toLowerCase())) return base;
  return `${base} – ${chosen}`;
}

/** The columns a booking row carries its service in. */
export interface BookedServiceNameRow {
  service_name_snapshot?: string | null;
  booking_item_name?: string | null;
  service_variant_name?: string | null;
}

/** {@link serviceWithOption} for a booking row: the name as booked first, then the service's name now. */
export function bookedServiceName(row: BookedServiceNameRow): string | null {
  return serviceWithOption(
    row.service_name_snapshot?.trim() || row.booking_item_name,
    row.service_variant_name,
  );
}
