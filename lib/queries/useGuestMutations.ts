import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { applyGuestMarketingPatch, touchesMarketing } from '@/lib/guests/marketing-patch';
import { invalidateBookingCaches } from '@/lib/queries/invalidateBookingCaches';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { GuestDetailResponse } from '@/types/guest-detail';
import type { GuestTimelineResponse } from '@/types/guest-timeline';

/** Editable fields on PATCH /api/venue/guests/[guestId]. */
export interface UpdateGuestInput {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  tags?: string[];
  customer_profile_notes?: string | null;
  marketing_consent?: boolean;
  marketing_opt_out?: boolean;
  /** Custom client field values — keys are field_key strings. */
  custom_fields?: Record<string, unknown>;
  /** Contact address (client-address services). */
  address_line1?: string | null;
  address_line2?: string | null;
  address_city?: string | null;
  address_postcode?: string | null;
}

/**
 * PATCH /api/venue/guests/[guestId] — edit guest profile, tags, notes, marketing.
 * Invalidates the guest detail + list so the screen refreshes.
 */
export function useUpdateGuest(guestId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  // Every cached copy of this contact, whatever booking-history limit it was
  // fetched at (the key's last segment).
  const detailKeyPrefix = queryKeys.guests.detail(accessToken, guestId).slice(0, -1);

  return useMutation({
    mutationFn: async (input: UpdateGuestInput): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>(`/api/venue/guests/${guestId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },
    /**
     * The marketing Switches are driven straight from this cache, so a tap only
     * moved them once the refetch landed — the control visibly snapped back
     * first. Patch the cached contact before the request goes out, and undo it
     * if the PATCH fails.
     */
    onMutate: async (input: UpdateGuestInput) => {
      const previous: [readonly unknown[], GuestDetailResponse | undefined][] = [];
      if (!touchesMarketing(input)) return { previous };
      // Stop an in-flight refetch from landing on top of the patch.
      await queryClient.cancelQueries({ queryKey: detailKeyPrefix });
      for (const [key, data] of queryClient.getQueriesData<GuestDetailResponse>({
        queryKey: detailKeyPrefix,
      })) {
        previous.push([key, data]);
        if (data) queryClient.setQueryData(key, applyGuestMarketingPatch(data, input));
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: () => {
      // Booking detail embeds the client (tags, profile notes) and the diary's bars show their
      // name: the shared booking refresh covers those and the client caches.
      invalidateBookingCaches(queryClient, accessToken);
    },
  });
}

/**
 * POST /api/venue/guests/[guestId]/message — send a custom email/SMS to the guest.
 */
export function useSendGuestMessage(guestId: string) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      message: string;
      channel: 'email' | 'sms' | 'both';
    }): Promise<{ success: boolean; errors?: string[] }> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<{ success: boolean; errors?: string[] }>(
        `/api/venue/guests/${guestId}/message`,
        { accessToken, method: 'POST', body: JSON.stringify(input) },
      );
    },
    onSuccess: () => {
      // Refresh the guest DETAIL (it embeds the communications log) and the
      // timeline — but NOT guests.all(), which would refetch the entire paginated
      // client roster on every message send. The detail key carries a trailing
      // bookingHistoryLimit segment, so invalidate by its prefix (drop the last
      // segment, derived from the factory) to match the cached detail at any limit.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.guests.detail(accessToken, guestId).slice(0, -1),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.guests.timeline(accessToken, guestId),
      });
    },
  });
}

/**
 * POST /api/venue/gdpr/erase-guest — permanently erase a guest's personal data (GDPR).
 * Invalidates the guest list so the screen refreshes after erasure.
 */
export function useEraseGuest() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ guestId, reason }: { guestId: string; reason?: string | null }): Promise<unknown> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<unknown>('/api/venue/gdpr/erase-guest', {
        method: 'POST',
        // The reason is required when the client has treatment records or alerts (web plan TR17).
        body: JSON.stringify({ guest_id: guestId, ...(reason?.trim() ? { reason: reason.trim() } : {}) }),
        accessToken,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.guests.all() });
    },
  });
}

/** GET /api/venue/guests/[guestId]/timeline — merged activity feed (Bearer). */
export function useGuestTimeline(guestId: string | null | undefined) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null && Boolean(guestId);

  return useQuery({
    queryKey: queryKeys.guests.timeline(accessToken, guestId),
    enabled,
    queryFn: async (): Promise<GuestTimelineResponse> => {
      if (!accessToken || !guestId) {
        throw new Error('Missing timeline parameters');
      }
      return apiFetch<GuestTimelineResponse>(`/api/venue/guests/${guestId}/timeline`, {
        accessToken,
      });
    },
  });
}
