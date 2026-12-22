import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** GET /api/venue/setup-status — onboarding checklist progress. */
export interface SetupStatus {
  setup_checklist_dismissed: boolean;
  /**
   * Optional steps this staff member snoozed with "Not now". Server-side so a
   * snooze holds across devices and sign-outs. Absent on older deploys.
   */
  setup_checklist_snoozed_keys?: string[];
  onboarding_completed: boolean;
  profile_complete: boolean;
  availability_set: boolean;
  guest_booking_ready: boolean;
  stripe_connected: boolean;
  first_booking_made: boolean;
  is_admin: boolean;
  // Extended fields returned by backend (may be absent on older deploys)
  booking_model?: string;
  pricing_tier?: string | null;
  active_booking_models?: unknown;
  enabled_models?: unknown;
  secondary_event_catalog_ready?: boolean;
  secondary_class_catalog_ready?: boolean;
  /** The public booking page's slug, for the first test booking step (web FR-11, 2 Dec 2026). */
  venue_slug?: string | null;
  secondary_resource_catalog_ready?: boolean;
  /*
    From the web of 2 Dec 2026 (FR-6b, FR-7, FR-15). All optional: an older web leaves them out,
    and the checklist then behaves as it did before.
  */
  /**
   * The suggestion rows this staff member has tapped through, kept on the server so they stay
   * ticked after signing out and on every device. Replaces the per-device store.
   */
  setup_checklist_clicked_keys?: string[];
  /** The booking link has been copied or shared, or a client has booked online. */
  booking_link_shared?: boolean;
  /** An active service asks for a deposit, full payment or a card: payments come early. */
  takes_online_payments?: boolean;
  /** An import has finished and was not undone: ticks that suggestion row (web import plan U20). */
  import_bookings_customers?: boolean;
  /** The business name, for the share sheet. */
  venue_name?: string | null;
  /**
   * The live collective this business is a member (not the host) of, else null. Its own page rests
   * and clients book on the shared page, which the host designs (web 13 Dec 2026; older web omits it).
   */
  collective_page?: { name: string; host_name: string } | null;
  /** Linked with another business, or in a collective. False offers the Work together row (CO-6). */
  work_together?: boolean;
  /** The checklist was finished or put away before the newer rows existed: they count as done. */
  later_rows_settled?: boolean;
}

export function useSetupStatus(enabled = true) {
  const accessToken = useAccessToken();
  const queryEnabled = enabled && isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: [...queryKeys.dashboard.all(), 'setupStatus', keyScope(accessToken)],
    enabled: queryEnabled,
    queryFn: async (): Promise<SetupStatus> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<SetupStatus>('/api/venue/setup-status', { accessToken });
    },
  });
}

/**
 * POST /api/venue/setup-checklist-snooze — record "Not now" on an optional step
 * (admin). The server rejects any key that is not genuinely optional, so callers
 * must only pass one of `OPTIONAL_SETUP_STEP_KEYS`.
 */
export function useSnoozeSetupStep() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (stepKey: string): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/setup-checklist-snooze', {
        accessToken,
        method: 'POST',
        body: JSON.stringify({ step_key: stepKey }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
    },
  });
}

/** POST /api/venue/setup-checklist-dismiss — hide the checklist (admin). */
export function useDismissSetupChecklist() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/setup-checklist-dismiss', {
        accessToken,
        method: 'POST',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
    },
  });
}

/**
 * DELETE /api/venue/setup-checklist-dismiss — bring a dismissed checklist back
 * (admin; web QA A-5, 2026-09-23). Clears this staff member's dismissal, so the
 * checklist shows again on every device they sign in on. Steps snoozed with
 * "Not now" stay snoozed.
 */
export function useRestoreSetupChecklist() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<unknown> => {
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      return apiFetch<unknown>('/api/venue/setup-checklist-dismiss', {
        accessToken,
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      // The setup status and the dashboard home both sit under dashboard.all().
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
    },
  });
}
