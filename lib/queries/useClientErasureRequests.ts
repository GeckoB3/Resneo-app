import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/**
 * Erasure requests (web PLAT-30, 2026-12-01). When a client deletes their ResNeo account, each
 * business they booked with is asked to delete their details. Every team member can see the
 * requests; only admins (`can_resolve`) answer one, by erasing the client or keeping their records
 * with a reason. Bearer:
 *
 *   GET  /api/venue/client-erasure-requests[?guest_id=]  `{ requests, can_resolve }`
 *   POST /api/venue/client-erasure-requests/{id}/erase    admin; 409 `already_answered` or `erase_blocked`
 *   POST /api/venue/client-erasure-requests/{id}/keep     admin, `{ note }` 1 to 500 characters
 */

export const CLIENT_ERASURE_REQUESTS_PATH = '/api/venue/client-erasure-requests';

export interface ClientErasureRequestItem {
  id: string;
  guest_id: string;
  client_name: string;
  requested_at: string;
  reason?: string | null;
}

export interface ClientErasureRequestsState {
  requests: ClientErasureRequestItem[];
  /** An admin: may erase the client or keep their records. */
  canResolve: boolean;
}

export interface ClientErasureAnswer {
  success: true;
  request_id: string;
  guest_id: string;
  status: 'erased' | 'kept';
}

/**
 * The business's open requests (newest first), or one client's with `guestId`. Null when they
 * cannot be read (an older server without the route, say): nothing then shows.
 */
export function useClientErasureRequests(guestId?: string | null, options?: { enabled?: boolean }) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: queryKeys.guests.erasureRequests(accessToken, guestId ?? null),
    enabled: (options?.enabled ?? true) && isBackendConfigured() && accessToken !== null,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ClientErasureRequestsState | null> => {
      const query = guestId ? `?guest_id=${encodeURIComponent(guestId)}` : '';
      try {
        const body = await apiFetch<{ requests?: ClientErasureRequestItem[]; can_resolve?: boolean }>(
          `${CLIENT_ERASURE_REQUESTS_PATH}${query}`,
          { accessToken: accessToken! },
        );
        return {
          requests: Array.isArray(body?.requests) ? body.requests : [],
          canResolve: body?.can_resolve === true,
        };
      } catch {
        // The requests simply do not show; the next visit reads them again.
        return null;
      }
    },
  });
}

/**
 * After an answer, or a refusal saying someone else answered (409) or it is gone (404): the
 * requests, the client list and the client's record are read again.
 */
function useRefreshAfterAnswer() {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.guests.all() });
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.guests.erasureRequestsAll() });
      }
    },
  };
}

/** POST .../{id}/erase: "Erase this client" (admins). A refusal's sentence is the ApiError's message. */
export function useEraseClientForRequest() {
  const accessToken = useAccessToken();
  const refresh = useRefreshAfterAnswer();
  return useMutation({
    mutationFn: async (requestId: string): Promise<ClientErasureAnswer> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<ClientErasureAnswer>(
        `${CLIENT_ERASURE_REQUESTS_PATH}/${encodeURIComponent(requestId)}/erase`,
        { method: 'POST', body: JSON.stringify({}), accessToken },
      );
    },
    ...refresh,
  });
}

/** POST .../{id}/keep `{ note }`: "Keep their records" (admins), with why. */
export function useKeepClientRecords() {
  const accessToken = useAccessToken();
  const refresh = useRefreshAfterAnswer();
  return useMutation({
    mutationFn: async ({ requestId, note }: { requestId: string; note: string }): Promise<ClientErasureAnswer> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<ClientErasureAnswer>(
        `${CLIENT_ERASURE_REQUESTS_PATH}/${encodeURIComponent(requestId)}/keep`,
        { method: 'POST', body: JSON.stringify({ note: note.trim() }), accessToken },
      );
    },
    ...refresh,
  });
}
