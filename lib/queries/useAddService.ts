/**
 * "Add a service" in Modify (web Docs/add-service-to-appointment-plan.md): add another service to an
 * appointment or visit, at this business or, in a live collective, at another business at the same
 * address. Three calls on the web server:
 *
 * - GET /api/venue/bookings/[id]/services: this business's services of the visit (the rows and
 *   versions the PATCH takes), whether the client is in, the suggested start, and the other
 *   businesses' services that can join;
 * - PATCH /api/venue/bookings/[id]/services: this business's services plus the new one (a single
 *   appointment becomes a visit);
 * - POST /api/venue/bookings/[id]/partner-service: one service at another business.
 *
 * An older web server answers the GET with 404 or 405: the section then says to update.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api/client';
import { invalidateBookingCaches } from '@/lib/queries/useBookingMutations';
import { useAccessToken } from '@/lib/queries/useAccessToken';

export interface AddServicePartRow {
  id: string;
  service_id: string;
  service_variant_id: string | null;
  calendar_id: string;
  name: string | null;
  booking_date: string;
  booking_time: string;
  booking_end_time: string | null;
  updated_at: string;
}

export interface AddServicePartnerCalendar {
  calendar_id: string;
  name: string;
  duration_minutes: number;
  price_pence: number | null;
  variants: { id: string; name: string; duration_minutes: number; price_pence: number | null }[];
  staff_note: string | null;
}

export interface AddServiceContext {
  booking_id: string;
  group_booking_id: string | null;
  linked_visit_id: string | null;
  booking_updated_at: string;
  booking_status: string;
  client_arrived: boolean;
  part: AddServicePartRow[];
  collective_id: string | null;
  suggested_start: string | null;
  venues: {
    venue_id: string;
    venue_label: string;
    services: { offering_id: string; name: string; calendars: AddServicePartnerCalendar[] }[];
  }[];
}

export interface OwnAddServiceBody {
  services: {
    booking_id?: string;
    service_id: string;
    service_variant_id?: string | null;
    calendar_id?: string | null;
    booking_date?: string;
    booking_time?: string;
  }[];
  known_booking_ids: string[];
  expected_versions: Record<string, string>;
  allow_outside_hours: boolean;
  dry_run: boolean;
  acknowledge_visit_overlap: boolean;
  skip_booking_modification_guest_notification: boolean;
}

export interface PartnerAddServiceBody {
  offering_id: string;
  calendar_id: string;
  service_variant_id: string | null;
  booking_date: string;
  booking_time: string;
  expected_updated_at: string | null;
  allow_outside_hours: boolean;
  acknowledge_visit_overlap: boolean;
  dry_run: boolean;
  notify_client: boolean;
}

export interface AddServiceOverlap {
  other_name: string;
  venue_name: string | null;
  start: string;
}

/** The services route's answer: the visit's services, the new one with `kind: 'add'`. */
export interface OwnAddServiceAnswer {
  ok: boolean;
  outside_hours?: boolean;
  visit_overlaps?: AddServiceOverlap[];
  services?: { id: string | null; kind: string; name: string; booking_time: string; booking_end_time: string; calendar_id: string }[];
}

export interface PartnerAddServiceAnswer {
  ok: boolean;
  service_name: string;
  calendar_name: string;
  venue_name: string;
  start_time: string;
  end_time: string;
  outside_hours: boolean;
  visit_overlaps: AddServiceOverlap[];
  guest_notified: boolean;
}

export function useAddServiceContext(bookingId: string | null | undefined, enabled: boolean) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: ['add-service-context', bookingId] as const,
    enabled: enabled && Boolean(bookingId) && Boolean(accessToken),
    staleTime: 0,
    queryFn: async (): Promise<AddServiceContext> =>
      apiFetch<AddServiceContext>(`/api/venue/bookings/${encodeURIComponent(bookingId!)}/services`, {
        accessToken: accessToken!,
      }),
  });
}

export function useAddServiceMutations(bookingId: string | null | undefined) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const path = (suffix: string) => `/api/venue/bookings/${encodeURIComponent(bookingId ?? '')}/${suffix}`;
  const done = () => {
    invalidateBookingCaches(queryClient, accessToken, bookingId);
    void queryClient.invalidateQueries({ queryKey: ['add-service-context', bookingId] });
  };

  const own = useMutation({
    mutationFn: async (body: OwnAddServiceBody): Promise<OwnAddServiceAnswer> =>
      apiFetch<OwnAddServiceAnswer>(path('services'), { accessToken: accessToken!, method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (_data, body) => {
      if (!body.dry_run) done();
    },
  });
  const partner = useMutation({
    mutationFn: async (body: PartnerAddServiceBody): Promise<PartnerAddServiceAnswer> =>
      apiFetch<PartnerAddServiceAnswer>(path('partner-service'), { accessToken: accessToken!, method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (_data, body) => {
      if (!body.dry_run) done();
    },
  });
  const notify = useMutation({
    mutationFn: async (): Promise<unknown> =>
      apiFetch<unknown>(path('guest-modification-notify'), { accessToken: accessToken!, method: 'POST', body: JSON.stringify({}) }),
  });
  return { own, partner, notify };
}
