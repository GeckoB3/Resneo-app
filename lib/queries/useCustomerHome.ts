import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/**
 * The customer hub, from `GET /api/v1/me/home`.
 *
 * These types MIRROR the web's `AccountHomeData` rather than reinterpreting it.
 * Only the fields this screen renders are declared, because a type that claims
 * to describe the whole payload has to be kept in step with it, and the parts
 * it gets wrong are invisible until something reads them.
 */

/** A booking, as the customer surface returns it. */
export interface CustomerBooking {
  id: string;
  venue_id: string;
  booking_date: string;
  booking_time: string;
  /**
   * When it starts and ends, as instants with the business's offset, and the business's zone
   * (sent by the web on every row). Used to tell upcoming from past on the business's clock.
   * Optional: older servers.
   */
  starts_at?: string;
  ends_at?: string | null;
  time_zone?: string;
  status: string;
  /** The deposit's own state and amount, as the web sends them on every row. */
  deposit_status?: string | null;
  deposit_amount_pence?: number | null;
  booking_model: string;
  payment_state?: string | null;
  booking_total_price_pence?: number | null;
  amount_paid_pence?: number | null;
  /** "HH:MM:SS", when the booking has an end. */
  booking_end_time?: string | null;
  /**
   * The multi-service visit this row is one service of, or null for a booking on its own, a
   * group, a class or an event (web split-visit plan 6.8, G4). Rows sharing it are one visit and
   * are listed as one card.
   */
  visit_key?: string | null;
  /** How many of the listed rows share `visit_key` (1 when it is null). */
  visit_service_count?: number;
  /** An appointment's service, and who it is with, for a visit card. */
  service_name?: string | null;
  person_name?: string | null;
}

export interface CustomerVenue {
  id: string;
  name: string;
  /** The currency the venue charges in ('GBP' or 'EUR'); pounds when missing (older servers). */
  currency?: string | null;
}

/**
 * One card per venue the customer has actually booked with.
 *
 * The counts come from guest aggregates rather than from the bookings array,
 * which is capped, so a loyal customer's history is not silently understated.
 */
export interface CustomerVenueHistory {
  venue: { id: string; name: string; slug: string | null };
  visits: number;
  first_booked_at: string | null;
  last_booked_at: string | null;
  /**
   * Deposits paid, in pence. NOT total spend, and must never be labelled as it.
   *
   * It sums paid deposits only and excludes the whole payments ledger, so a
   * customer who paid five hundred pounds in full would see the fifty pound
   * deposit and conclude ResNeo had lost the rest.
   */
  deposits_paid_minor: number;
  next_booking: CustomerBooking | null;
  /** Where "Book again" goes, or null when nothing can be carried over. */
  rebook_href: string | null;
}

export interface CustomerHome {
  next_booking: CustomerBooking | null;
  next_booking_form_links: { name: string; url: string }[];
  /**
   * FALSE when the forms lookup failed.
   *
   * The distinction the web went out of its way to preserve, and it must
   * survive the trip: an empty list with `checked: false` means "we do not
   * know", not "nothing to do". A customer told they have nothing outstanding,
   * who in fact has an unsigned waiver, finds out at the door.
   */
  next_booking_forms_checked: boolean;
  /** How many of the OTHER listed bookings still need a form. */
  later_bookings_needing_forms: number;
  next_booking_appointment: { service: string | null; practitioner: string | null };
  /** Upcoming booking ROWS: a two-service visit counts twice. Kept for older servers. */
  upcoming_count: number;
  /**
   * Upcoming VISITS: a multi-service visit counts once (web split-visit plan 6.8, G4). The hub's
   * count reads this, falling back to `upcoming_count` when a server does not send it.
   */
  upcoming_visit_count?: number;
  /** The bookings after `next_booking`, already one row per visit on the server. */
  upcoming_after_next: CustomerBooking[];
  outstanding_payments: CustomerBooking[];
  venues: CustomerVenue[];
  venue_history: CustomerVenueHistory[];
  /** Relationships beyond the ones listed, so the count is never silently cut. */
  venue_history_hidden: number;
  credits: { total_remaining: number; venue_count: number; next_expiry: string | null };
  memberships: { active_count: number; cancelling_count: number };
}

export function useCustomerHome() {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: queryKeys.customer.home(accessToken),
    enabled,
    queryFn: async (): Promise<CustomerHome> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<CustomerHome>('/api/v1/me/home', { accessToken });
    },
  });
}

/** Venue name for a booking, falling back to a neutral word rather than an id. */
export function venueNameFor(home: CustomerHome | undefined, venueId: string): string {
  return home?.venues.find((v) => v.id === venueId)?.name ?? 'the business';
}

/**
 * The currency a venue's amounts are shown in, from the hub's venue list (QA 2026-11-08
 * DEVICE-F13: a client's amounts were all shown in pounds). Null means pounds.
 */
export function venueCurrencyFor(home: CustomerHome | undefined, venueId: string): string | null {
  return home?.venues?.find((v) => v.id === venueId)?.currency ?? null;
}

/**
 * What is still owed on a booking, in pence, or null when nothing is.
 *
 * Both halves matter, which is why this is a function rather than a read of
 * `payment_state`: a free booking is `unpaid` with nothing owing, and reading
 * the state alone would put it on an outstanding list and ask the customer for
 * nothing.
 */
export function balancePenceFor(booking: CustomerBooking): number | null {
  const total = booking.booking_total_price_pence ?? 0;
  const paid = booking.amount_paid_pence ?? 0;
  const owed = total - paid;
  return owed > 0 ? owed : null;
}
