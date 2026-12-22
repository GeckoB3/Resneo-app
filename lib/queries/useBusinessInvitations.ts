/**
 * Invitations to a business that may not be on ResNeo yet (web UX audit CO-2, CO-3), and starting a
 * shared booking page with the people who work with you (CO-6). Admin only, as the rest of linking.
 *
 * A server from before invitations answers 404, and one whose table is not there yet answers
 * `available: false`. Both read as "not available", so nothing is offered that cannot work.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { VenueLookupResponse } from '@/types/linked-venues';
import type {
  BusinessInvitationsResponse,
  InvitationPreview,
  InvitationTaken,
  SendableInvitation,
  StartCollectivePayload,
  StartedCollective,
} from '@/types/business-invitations';

const ROUTE = '/api/venue/account-links/invitations';

const NOT_AVAILABLE: BusinessInvitationsResponse = { available: false, missing: true, max: 0, collective: null, invitations: [] };

/** The route is not on this server at all, rather than failing on it. */
function isMissingRoute(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 405);
}

export function useBusinessInvitations(options?: { enabled?: boolean }) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: queryKeys.linkedVenues.invitations(accessToken),
    enabled: isBackendConfigured() && accessToken !== null && (options?.enabled ?? true),
    queryFn: async (): Promise<BusinessInvitationsResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      try {
        const data = await apiFetch<Partial<BusinessInvitationsResponse>>(ROUTE, { accessToken });
        return {
          available: data.available === true,
          missing: false,
          max: data.max ?? 0,
          collective: data.collective ?? null,
          invitations: data.invitations ?? [],
        };
      } catch (error) {
        if (isMissingRoute(error)) return NOT_AVAILABLE;
        throw error;
      }
    },
  });
}

/** One screen makes an invitation and another lists them, so every change reads the list again. */
function useRereadInvitations() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.invitations(accessToken) });
}

/** Make an invitation: to the collective this business hosts, or, without one, to link with it. */
export function useCreateBusinessInvitation() {
  const accessToken = useAccessToken();
  const reread = useRereadInvitations();
  return useMutation({
    mutationFn: async (input: { name: string; collectiveId: string | null }): Promise<SendableInvitation> => {
      if (!accessToken) throw new Error('Missing access token');
      const data = await apiFetch<{ invitation: SendableInvitation }>(ROUTE, {
        accessToken,
        method: 'POST',
        body: JSON.stringify({
          name: input.name,
          ...(input.collectiveId ? { collective_id: input.collectiveId } : {}),
        }),
      });
      return data.invitation;
    },
    onSettled: reread,
  });
}

/** Give an invitation another 30 days and hand back its words to send again. */
export function useResendBusinessInvitation() {
  const accessToken = useAccessToken();
  const reread = useRereadInvitations();
  return useMutation({
    mutationFn: async (id: string): Promise<SendableInvitation> => {
      if (!accessToken) throw new Error('Missing access token');
      const data = await apiFetch<{ invitation: SendableInvitation }>(`${ROUTE}/${encodeURIComponent(id)}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({ action: 'resend' }),
      });
      return data.invitation;
    },
    onSettled: reread,
  });
}

/** Cancel an invitation: the link that was sent stops working. */
export function useCancelBusinessInvitation() {
  const accessToken = useAccessToken();
  const reread = useRereadInvitations();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      if (!accessToken) throw new Error('Missing access token');
      await apiFetch<unknown>(`${ROUTE}/${encodeURIComponent(id)}`, { accessToken, method: 'DELETE' });
    },
    onSettled: reread,
  });
}

/** An invitation this business was sent: who from, to what, and whether it can still be taken up. */
export function useOpenInvitation(token: string | null) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: queryKeys.linkedVenues.openInvitation(accessToken, token),
    enabled: isBackendConfigured() && accessToken !== null && Boolean(token),
    // Whether it still works can change on another device, so it is never answered from memory.
    staleTime: 0,
    gcTime: 0,
    queryFn: async (): Promise<InvitationPreview> => {
      if (!accessToken || !token) throw new Error('Missing access token');
      const data = await apiFetch<{ invitation: InvitationPreview }>(
        `${ROUTE}/open?token=${encodeURIComponent(token)}`,
        { accessToken },
      );
      return data.invitation;
    },
  });
}

/** Take an invitation up. Joining, or the link, is still agreed afterwards on its own screen. */
export function useTakeUpInvitation() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string): Promise<InvitationTaken> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<InvitationTaken>(`${ROUTE}/open`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify({ token }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.collectives.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.incoming(accessToken) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.list(accessToken) });
    },
  });
}

/** "No, thank you": this invitation is forgotten, if it is the one kept on this login. */
export function useDeclineInvitation() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string): Promise<void> => {
      if (!accessToken) throw new Error('Missing access token');
      await apiFetch<unknown>(`${ROUTE}/open?token=${encodeURIComponent(token)}`, { accessToken, method: 'DELETE' });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.incoming(accessToken) });
    },
  });
}

/** Look one business up as it is picked for a shared booking page: could it be asked to join? */
export function useCheckForSharedPage() {
  const accessToken = useAccessToken();
  return useMutation({
    mutationFn: async (slug: string): Promise<VenueLookupResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<VenueLookupResponse>(
        `/api/venue/account-links/lookup?slug=${encodeURIComponent(slug.trim().toLowerCase())}&collective=1`,
        { accessToken },
      );
    },
  });
}

/** Start a collective and ask everyone at once: `POST /api/venue/collectives/start` (CO-6). */
export function useStartCollective() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: StartCollectivePayload): Promise<StartedCollective> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<StartedCollective>('/api/venue/collectives/start', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.collectives.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.services.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.staffCollective.all() });
    },
  });
}
