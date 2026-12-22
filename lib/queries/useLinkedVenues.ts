import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type {
  AccountLinksListResponse,
  AuditFilters,
  AuditResponse,
  CreateLinkPayload,
  IncomingLinksResponse,
  AcceptCollectiveWithLink,
  CollectiveBreakAcknowledgement,
  LinkSetupPayload,
  LinkSetupResponse,
  InviteCreateResponse,
  InviteVerifyResponse,
  LinkGrant,
  LinkGrantPair,
  LinkedNotificationPrefs,
  LinkResponse,
  MyCalendarsResponse,
  RespondLinkAction,
  VenueLookupResponse,
  VenueSearchResponse,
} from '@/types/linked-venues';
import { resolveLinkedNotificationPrefs } from '@/types/linked-venues';

/**
 * GET /api/venue/account-links — all links + eligibility for the current venue (admin, Bearer).
 * `enabled: false` skips the read, e.g. for a login that is not an admin (the route answers 403).
 */
export function useLinkedVenues(options?: { enabled?: boolean }) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null && (options?.enabled ?? true);

  return useQuery({
    queryKey: queryKeys.linkedVenues.list(accessToken),
    enabled,
    queryFn: async (): Promise<AccountLinksListResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<AccountLinksListResponse>('/api/venue/account-links', { accessToken });
    },
  });
}

/**
 * GET /api/venue/account-links/incoming — incoming requests + pending changes
 * (banner feed). The route is admin-only, so the global banner passes
 * `enabled: isAdmin` to avoid a 403 round-trip for non-admin staff.
 */
export function useIncomingLinks(options?: { enabled?: boolean }) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null && (options?.enabled ?? true);

  return useQuery({
    queryKey: queryKeys.linkedVenues.incoming(accessToken),
    enabled,
    queryFn: async (): Promise<IncomingLinksResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<IncomingLinksResponse>('/api/venue/account-links/incoming', { accessToken });
    },
  });
}

/**
 * PATCH /api/venue/account-links/[id] — respond to a pending request or cancel
 * your own pending request. Phase 1 covers `accept` / `reject` / `cancel`;
 * `accept_with_changes` (Phase 2) and the negotiated actions (Phase 3) carry an
 * optional `grants` pair in the body (required by the server for
 * `accept_with_changes` / `propose_change`).
 *
 * Not optimistic — a status transition is server-authoritative and the
 * partner's view must agree, so we show a pending spinner and invalidate the
 * list on settle rather than guessing the next state locally.
 */
export function useRespondLink() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      linkId: string;
      action: RespondLinkAction;
      /** Required for `accept_with_changes` / `propose_change`. */
      grants?: LinkGrantPair;
      /** On accept: also join the collective proposed with the request (web plan L4, L5). */
      collective?: AcceptCollectiveWithLink;
      /**
       * `accept_change` on a link that holds a collective together: the plan the venue was shown
       * (CQ-01). Without it, or when it no longer matches, the server answers 409
       * `LINK_HOLDS_COLLECTIVE` with the plan and changes nothing.
       */
      acknowledge?: CollectiveBreakAcknowledgement | null;
      /** On accept: also ask them to join the collective this venue hosts (CO-14). Safe to repeat. */
      inviteTo?: string;
    }): Promise<LinkResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<LinkResponse>(`/api/venue/account-links/${input.linkId}`, {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify({
          action: input.action,
          grants: input.grants,
          collective: input.collective,
          ...(input.acknowledge ? { acknowledge_collective: input.acknowledge } : {}),
          ...(input.inviteTo ? { invite_to: input.inviteTo } : {}),
        }),
      });
    },
    onSettled: (_data, _err, input) => {
      if (input.acknowledge) invalidateCollectiveViews(queryClient);
      if (input.inviteTo) void queryClient.invalidateQueries({ queryKey: queryKeys.collectives.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      // Link/grant changes alter which linked calendars are visible — refresh the
      // linked-calendar feed (Calendar-tab chips + Bookings venue filter; no realtime).
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
    },
  });
}

/**
 * A link change that took a venue out of a collective, or ended it (CQ-01): the collective's screens,
 * the services it parked and the staff booking scope all change with it.
 */
function invalidateCollectiveViews(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.collectives.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.services.all() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.staffCollective.all() });
}

// ---------------------------------------------------------------------------
// Phase 2 — send request + permission editor + invite/QR
// ---------------------------------------------------------------------------

/**
 * GET /api/venue/account-links/search?q= — venue search-by-name (also matches
 * slug). The component owns debouncing via the query key (re-keyed on the
 * trimmed term); the query only runs once the term is ≥2 chars. Results are
 * capped server-side (≤8) with a `truncated` flag.
 */
export function useVenueSearch(q: string) {
  const accessToken = useAccessToken();
  const term = q.trim();
  const enabled = isBackendConfigured() && accessToken !== null && term.length >= 2;

  return useQuery({
    queryKey: queryKeys.linkedVenues.search(accessToken, term),
    enabled,
    queryFn: async (): Promise<VenueSearchResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<VenueSearchResponse>(
        `/api/venue/account-links/search?q=${encodeURIComponent(term)}`,
        { accessToken },
      );
    },
  });
}

/** GET /api/venue/account-links/lookup?slug= — resolve a pasted booking-page slug. */
export function useVenueLookup(slug: string | null | undefined, options?: { collective?: boolean }) {
  const accessToken = useAccessToken();
  const trimmed = slug?.trim().toLowerCase() ?? '';
  const enabled = isBackendConfigured() && accessToken !== null && trimmed.length > 0;
  const withCollective = options?.collective === true;

  return useQuery({
    queryKey: queryKeys.linkedVenues.lookup(accessToken, trimmed, withCollective),
    enabled,
    queryFn: async (): Promise<VenueLookupResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      // `&collective=1` adds the venue's standing for a collective the caller would host, so the
      // setup wizard can withhold its collective step with the reason before anything is sent.
      return apiFetch<VenueLookupResponse>(
        `/api/venue/account-links/lookup?slug=${encodeURIComponent(trimmed)}${withCollective ? '&collective=1' : ''}`,
        { accessToken },
      );
    },
  });
}

/**
 * POST /api/venue/account-links/setup: one call for a link request and, at full access both
 * ways, the collective started with it (web plan L3). A refusal's `field` says which wizard step
 * it belongs to; `ApiError.body` carries it.
 */
export function useLinkSetup() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: LinkSetupPayload): Promise<LinkSetupResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<LinkSetupResponse>('/api/venue/account-links/setup', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.collectives.all() });
    },
  });
}

/**
 * GET /api/venue/account-links/my-calendars — this venue's own calendars, for
 * the §18 "which of your calendars?" scope picker. Any staff role (not gated to
 * admins), so it's safe to fetch wherever the editor mounts.
 */
export function useMyCalendars() {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: queryKeys.linkedVenues.myCalendars(accessToken),
    enabled,
    queryFn: async (): Promise<MyCalendarsResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<MyCalendarsResponse>('/api/venue/account-links/my-calendars', {
        accessToken,
      });
    },
  });
}

/**
 * POST /api/venue/account-links — send a new link request. Spinner + invalidate
 * on success (a new pending link must appear in the list); the caller surfaces
 * 409/429 errors inline.
 */
export function useSendLink() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateLinkPayload): Promise<LinkResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<LinkResponse>('/api/venue/account-links', {
        accessToken,
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      // Link/grant changes alter which linked calendars are visible — refresh the
      // linked-calendar feed (Calendar-tab chips + Bookings venue filter; no realtime).
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
    },
  });
}

/**
 * POST /api/venue/account-links/invite — mint a one-time, 30-day shareable
 * invite link (+ server-rendered QR data URL). Not cached: each call mints a
 * fresh token, so this is a mutation triggered when the invite sheet opens.
 */
export function useCreateInvite() {
  const accessToken = useAccessToken();

  return useMutation({
    mutationFn: async (): Promise<InviteCreateResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<InviteCreateResponse>('/api/venue/account-links/invite', {
        accessToken,
        method: 'POST',
      });
    },
  });
}

/**
 * GET /api/venue/account-links/invite?token= — verify a shareable invite token
 * (deep-link entry point) and resolve the initiating venue so the request sheet
 * can be pre-filled.
 */
export function useVerifyInvite(token: string | null | undefined) {
  const accessToken = useAccessToken();
  const trimmed = token?.trim() ?? '';
  const enabled = isBackendConfigured() && accessToken !== null && trimmed.length > 0;

  return useQuery({
    queryKey: queryKeys.linkedVenues.invite(accessToken, trimmed),
    enabled,
    queryFn: async (): Promise<InviteVerifyResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<InviteVerifyResponse>(
        `/api/venue/account-links/invite?token=${encodeURIComponent(trimmed)}`,
        { accessToken },
      );
    },
  });
}

/**
 * DELETE /api/venue/account-links/[id] — unlink an accepted (or suspended) link. On a link that holds
 * a collective together the body carries `acknowledge_collective`, the plan the venue was shown
 * (CQ-01); without it the server answers 409 `LINK_HOLDS_COLLECTIVE` and unlinks nothing.
 */
export function useUnlinkVenue() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      linkId: string;
      acknowledge?: CollectiveBreakAcknowledgement | null;
    }): Promise<{ ok: boolean }> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<{ ok: boolean }>(`/api/venue/account-links/${input.linkId}`, {
        accessToken,
        method: 'DELETE',
        ...(input.acknowledge ? { body: JSON.stringify({ acknowledge_collective: input.acknowledge }) } : {}),
      });
    },
    onSettled: (_data, _err, input) => {
      // A link change can take a venue out of a collective, or end it (CQ-01).
      if (input.acknowledge) invalidateCollectiveViews(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      // Link/grant changes alter which linked calendars are visible — refresh the
      // linked-calendar feed (Calendar-tab chips + Bookings venue filter; no realtime).
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
    },
  });
}

// ---------------------------------------------------------------------------
// Phase 3 — negotiation + unilateral grant/reduce + audit log
// ---------------------------------------------------------------------------

/**
 * POST /api/venue/account-links/[id]/grant — unilaterally EXPAND the access your
 * venue grants the other (increase-only; clears any pending change). Immediate,
 * needs no consent. The server validates increase-only; the caller gates the UI
 * via `classifyGrantChange`/`isIncreaseOnly`. Rate-limited 30/60s. Not optimistic
 * — a grant transition is server-authoritative, so spinner + invalidate on settle.
 */
export function useGrantAccess() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { linkId: string; grant: LinkGrant }): Promise<LinkResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<LinkResponse>(`/api/venue/account-links/${input.linkId}/grant`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify({ grant: input.grant }),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      // Link/grant changes alter which linked calendars are visible — refresh the
      // linked-calendar feed (Calendar-tab chips + Bookings venue filter; no realtime).
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
    },
  });
}

/**
 * POST /api/venue/account-links/[id]/reduce — unilaterally REDUCE the access your
 * venue grants the other (reduce-only). Immediate, needs no consent. Reducing to
 * zero-way is a 422 ("use Unlink instead"); the caller gates the UI via the pure
 * grant helpers. Rate-limited 30/60s.
 */
export function useReduceAccess() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      linkId: string;
      grant: LinkGrant;
      /** On a link that holds a collective together: the plan the venue was shown (CQ-01). */
      acknowledge?: CollectiveBreakAcknowledgement | null;
    }): Promise<LinkResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<LinkResponse>(`/api/venue/account-links/${input.linkId}/reduce`, {
        accessToken,
        method: 'POST',
        body: JSON.stringify({
          grant: input.grant,
          ...(input.acknowledge ? { acknowledge_collective: input.acknowledge } : {}),
        }),
      });
    },
    onSettled: (_data, _err, input) => {
      if (input.acknowledge) invalidateCollectiveViews(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedVenues.all() });
      // Link/grant changes alter which linked calendars are visible — refresh the
      // linked-calendar feed (Calendar-tab chips + Bookings venue filter; no realtime).
      void queryClient.invalidateQueries({ queryKey: queryKeys.linkedCalendar.all() });
    },
  });
}

/** Stable cache-key fragment for the audit filters (so a page/filter change re-keys). */
function auditFiltersKey(filters: AuditFilters): string {
  return [
    filters.page ?? 1,
    filters.pageSize ?? null,
    filters.action || null,
    filters.from || null,
    filters.to || null,
    filters.actingUserId || null,
  ].join('|');
}

/**
 * GET /api/venue/account-links/[id]/audit — paginated cross-venue audit log for a
 * link, with optional action / date / acting-user filters. View-only (no CSV on
 * mobile). `keepPreviousData` keeps the list visible while paging/filtering.
 */
export function useLinkedVenueAudit(linkId: string | null | undefined, filters: AuditFilters) {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null && !!linkId;
  const filtersKey = auditFiltersKey(filters);

  return useQuery({
    queryKey: queryKeys.linkedVenues.audit(accessToken, linkId, filtersKey),
    enabled,
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<AuditResponse> => {
      if (!accessToken) throw new Error('Missing access token');
      if (!linkId) throw new Error('Missing link id');
      const qs = new URLSearchParams();
      qs.set('page', String(filters.page ?? 1));
      if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));
      if (filters.action) qs.set('action', filters.action);
      if (filters.actingUserId) qs.set('actingUserId', filters.actingUserId);
      if (filters.from) qs.set('from', filters.from);
      if (filters.to) qs.set('to', filters.to);
      return apiFetch<AuditResponse>(
        `/api/venue/account-links/${linkId}/audit?${qs.toString()}`,
        { accessToken },
      );
    },
  });
}

// ---------------------------------------------------------------------------
// Per-venue email notification prefs for cross-venue activity (web §17.4)
// ---------------------------------------------------------------------------

/** GET /api/venue/notifications/preferences — this venue's linked-activity email prefs. */
export function useLinkedNotificationPrefs() {
  const accessToken = useAccessToken();
  const enabled = isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: queryKeys.linkedVenues.notificationPrefs(accessToken),
    enabled,
    queryFn: async (): Promise<LinkedNotificationPrefs> => {
      if (!accessToken) throw new Error('Missing access token');
      const res = await apiFetch<{ prefs: unknown }>('/api/venue/notifications/preferences', {
        accessToken,
      });
      return resolveLinkedNotificationPrefs(res.prefs);
    },
  });
}

/**
 * PATCH /api/venue/notifications/preferences — toggle which cross-venue write
 * events email this venue (admin-only server-side; in-app rows are unaffected).
 * Optimistic: the switch flips immediately and rolls back on error.
 */
export function useUpdateLinkedNotificationPrefs() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const key = queryKeys.linkedVenues.notificationPrefs(accessToken);

  return useMutation({
    mutationFn: async (
      patch: Partial<LinkedNotificationPrefs>,
    ): Promise<LinkedNotificationPrefs> => {
      if (!accessToken) throw new Error('Missing access token');
      const res = await apiFetch<{ prefs: unknown }>('/api/venue/notifications/preferences', {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      return resolveLinkedNotificationPrefs(res.prefs);
    },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<LinkedNotificationPrefs>(key);
      if (previous) {
        queryClient.setQueryData<LinkedNotificationPrefs>(key, { ...previous, ...patch });
      }
      return { previous };
    },
    onError: (_err, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (prefs) => {
      queryClient.setQueryData(key, prefs);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}
