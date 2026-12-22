/**
 * Linked Venues (web: "Linked Accounts") — shared types for the mobile app.
 *
 * Ported from the web reference `src/lib/linked-accounts/{types,calendar}.ts`.
 * The API returns links already framed for "me" (iCan / theyCan), so the app
 * never deals with the raw low/high column model — see Docs/LINKED_VENUES_IMPLEMENTATION_PLAN.md §2.
 */

import type { CalendarScheduleRow } from '@/lib/calendar/calendar-hours';
import type { LeavePeriodInput } from '@/lib/calendar/schedule-closures';
import type { VenueWideBlock } from '@/lib/calendar/venue-closures';
import type { InviteOnAccept, InviteOutcome } from './business-invitations';
import type { JoinConsents } from './collectives';
import type { ScheduleBlockDTO } from './schedule-blocks';
import type { OpeningHours } from './venue';

// ---------------------------------------------------------------------------
// Core enums
// ---------------------------------------------------------------------------

export type LinkStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'revoked'
  | 'expired'
  | 'suspended';

export type LinkCalendarVisibility = 'none' | 'time_only' | 'full_details';

export type LinkActionLevel = 'none' | 'edit_existing' | 'create_edit_cancel';

export type LinkTerminationReason =
  | 'unlinked'
  | 'subscription_lapsed'
  | 'venue_deleted'
  | 'plan_ineligible'
  | 'request_expired';

// ---------------------------------------------------------------------------
// Permission grant model (§2.2)
// ---------------------------------------------------------------------------

/** One direction of a link's permissions. */
export interface LinkGrant {
  calendar: LinkCalendarVisibility;
  pii: boolean;
  act: LinkActionLevel;
  /**
   * Calendar-scoped sharing (§18): the granting venue's practitioner/calendar
   * ids this direction is limited to. `null`/`undefined`/empty = ALL of the
   * granting venue's calendars. Only meaningful when calendar is not `none`.
   */
  calendarIds?: string[] | null;
}

/** A pair of grants as sent to the API. `mine` = what I expose to them; `theirs` = what they expose to me. */
export interface LinkGrantPair {
  mine: LinkGrant;
  theirs: LinkGrant;
}

// ---------------------------------------------------------------------------
// Link views (perspective-resolved for "me")
// ---------------------------------------------------------------------------

export interface AccountLinkView {
  id: string;
  status: LinkStatus;
  /**
   * The other venue on this link. `name` carries "{name} in {town}" when it shares a name with
   * another venue in the answer or with yours (CQ-07); `town` is set when its Profile gives one.
   */
  otherVenue: { id: string; name: string; slug: string; town?: string | null };
  /** Whether this venue initiated the request. */
  initiatedByMe: boolean;
  /** What I am allowed to do to the other venue's data. */
  iCan: LinkGrant;
  /** What the other venue is allowed to do to my data. */
  theyCan: LinkGrant;
  requestMessage: string | null;
  /** A pending negotiated permission change, if one is awaiting acceptance. */
  pendingChange: {
    proposedByMe: boolean;
    iCan: LinkGrant;
    theyCan: LinkGrant;
    proposedAt: string;
  } | null;
  createdAt: string;
  respondedAt: string | null;
  terminatedAt: string | null;
  terminationReason: LinkTerminationReason | null;
}

/** Whether this venue may hold / create links right now (§eligibility). */
export interface LinkEligibility {
  feature: boolean;
  canCreate: boolean;
  reason: string | null;
}

// ---------------------------------------------------------------------------
// Constants (§2.1) — keep in sync with the web reference
// ---------------------------------------------------------------------------

export const LIVE_LINK_STATUSES: LinkStatus[] = ['pending', 'accepted', 'suspended'];
export const PAST_LINK_STATUSES: LinkStatus[] = ['rejected', 'revoked', 'expired'];

/** Default preset for a new link request, mutually applied (§5.4). */
export const DEFAULT_LINK_GRANT: LinkGrant = {
  calendar: 'full_details',
  pii: true,
  act: 'edit_existing',
};

export const MAX_PENDING_OUTGOING_REQUESTS = 10;
export const PENDING_REQUEST_EXPIRY_DAYS = 30;
export const SUSPENDED_LINK_EXPIRY_DAYS = 30;
/** Soft UI warning when live link count reaches this threshold (§3). */
export const LINK_COUNT_SOFT_WARNING = 10;

// ---------------------------------------------------------------------------
// API request payloads
// ---------------------------------------------------------------------------

export interface CreateLinkPayload {
  targetSlug: string;
  requestMessage?: string;
  grants: LinkGrantPair;
}

export type RespondLinkAction =
  | 'accept'
  | 'accept_with_changes'
  | 'reject'
  | 'cancel'
  | 'propose_change'
  | 'accept_change'
  | 'reject_change'
  | 'cancel_change';

/**
 * Joining the collective proposed with a link request, on `accept` / `accept_with_changes`
 * (web plan L4, L5). The choices are the join preview's, as `JoinChoices` turns them into.
 */
export interface AcceptCollectiveWithLink {
  collective_id: string;
  consent_version: string;
  /** The two ticks (CO-12). An older server ignores them. */
  consents?: JoinConsents;
  same_name_choices?: {
    item_id: string;
    choice: 'use_mine' | 'add_new';
    my_service_id?: string;
    option_map?: { my_variant_id: string; host_variant_id: string | null }[];
  }[];
  own_service_choices?: { service_id: string; choice: 'ask' | 'park' }[];
  form_choices?: { host_type_id: string; choice: 'use_existing' | 'use_theirs'; my_type_id?: string }[];
  turn_on_forms?: boolean;
  /** The "Share client lists?" answer when the collective offers it (web 2026-11-15, D10). */
  share_clients?: 'share' | 'not_now';
}

export interface RespondLinkPayload {
  action: RespondLinkAction;
  grants?: LinkGrantPair;
  collective?: AcceptCollectiveWithLink;
}

/**
 * POST /api/venue/account-links/setup: a link request and, at full access both ways, a collective
 * with it, in one call (web plan L3). Refusals carry `field` so the wizard shows them on their step.
 */
export interface LinkSetupPayload {
  targetSlug: string;
  requestMessage?: string;
  grants: LinkGrantPair;
  collective?: { name: string; slug: string };
  /** The collective this venue hosts: the other venue is invited to it with the link (CQ-17.7). Never with `collective`. */
  inviteTo?: string;
}

export type LinkSetupErrorField = 'venue' | 'level' | 'collective' | 'venues' | 'name' | 'slug' | 'plan';

export interface LinkSetupResponse {
  link: AccountLinkView | null;
  collective: { id: string; name: string; slug: string } | null;
  /** The collective the other venue was invited to, when the request sent `inviteTo` (CQ-17.7). */
  invitedTo?: { id: string; name: string } | null;
}

/** The collective invitation that rides on a pending link request (web plan L11). */
export interface ProposedCollectiveSummary {
  id: string;
  name: string;
  slug: string;
  serviceModel: string;
  /** The collective already has two venues in: the venue joins it, rather than starting it (2026-10-28). */
  live?: boolean;
}

/** One venue's standing for a collective the caller would host (web `collective-standing.ts`). */
export interface CollectiveStandingResult {
  standing: 'ok' | 'no_payments' | 'blocked';
  /** The reason line for `blocked`; the warning for `no_payments`; null when `ok`. */
  reason: string | null;
  detail: string | null;
}

// ---------------------------------------------------------------------------
// API response shapes (§2.4)
// ---------------------------------------------------------------------------

export interface AccountLinksListResponse {
  eligibility: LinkEligibility;
  venue: { id: string; name: string; slug: string };
  links: AccountLinkView[];
  outgoingPendingCount: number;
  maxOutgoingPending: number;
  /** The collective invitation riding on a pending request, by link id (web plan L11). Absent on older servers. */
  proposedCollectives?: Record<string, ProposedCollectiveSummary>;
  /** Each active link that holds this venue's collective together, by link id (CQ-01). Absent on older servers. */
  collectiveHolds?: Record<string, LinkCollectiveHold>;
  /** The collective this venue hosts, by the id of each request it could be answered with (CO-14). Absent on older servers. */
  inviteOnAccept?: Record<string, InviteOnAccept>;
}

// ---------------------------------------------------------------------------
// Links that hold a collective together (CQ-01; web `collective-link-break.ts`, 2026-10-29)
// ---------------------------------------------------------------------------

export type LinkBreakOutcome = 'continues' | 'ends' | 'waits';

export interface LinkBreakVenue {
  venueId: string;
  name: string;
}

/** What a link change does to the collective, in names. */
export interface LinkBreakPlan {
  /** The venues that leave, in the order they are released. Never the host. */
  leaving: LinkBreakVenue[];
  /** The venues still in afterwards, host first. */
  remaining: LinkBreakVenue[];
  outcome: LinkBreakOutcome;
}

/** A link between two venues of the same live collective that holds it together, seen from one of them. */
export interface LinkCollectiveHold {
  collectiveId: string;
  collectiveName: string;
  hostVenueId: string;
  hostName: string;
  iAmHost: boolean;
  otherIsHost: boolean;
  /** I unlink, reduce, or propose a change they accept: the cause is me. */
  ifIChange: LinkBreakPlan;
  /** I accept a change they proposed: the cause is them. */
  ifTheyChange: LinkBreakPlan;
}

/** What a 409 `LINK_HOLDS_COLLECTIVE` carries: the plan for this change, as it stands now. */
export interface LinkCollectiveBreak {
  collectiveId: string;
  collectiveName: string;
  hostVenueId: string;
  hostName: string;
  iAmHost: boolean;
  otherIsHost: boolean;
  plan: LinkBreakPlan;
}

/** "I have seen this": sent with Unlink, Reduce access and Accept change; it must match the server's plan. */
export interface CollectiveBreakAcknowledgement {
  collective_id: string;
  leaving: string[];
  outcome: LinkBreakOutcome;
}

/** A pending request in the banner feed, naming the collective proposed with it, if any. */
export interface IncomingFeedRequest {
  id: string;
  otherVenueName: string;
  createdAt: string;
  /** `live`: the collective already has two venues in, so the venue joins it (2026-10-28). */
  collective?: { id: string; name: string; live?: boolean } | null;
}

/**
 * GET /api/venue/account-links/incoming (web plan §4): what each venue is waiting for. Every
 * array but the first two may be absent on an older server.
 */
export interface IncomingLinksResponse {
  incomingRequests: IncomingFeedRequest[];
  /** Requests this venue sent that are still unanswered. */
  outgoingRequests?: IncomingFeedRequest[];
  pendingChanges: { id: string; otherVenueName: string }[];
  /** For a host: collectives with two venues in and nothing bookable on the page yet. */
  collectiveSetup?: {
    collectiveId: string;
    name: string;
    slug: string;
    memberNames: string[];
    reason: 'no_services' | 'no_calendars';
  }[];
  /** For a member: collectives whose host is still setting the page up. */
  memberWaiting?: { collectiveId: string; name: string; hostName: string }[];
  /**
   * Invitations to a shared-services collective from a host this venue is already linked with, so
   * no link request carries them (2026-10-28); one that rides on a request is answered with it.
   * Absent on older servers.
   */
  incomingInvitations?: { collectiveId: string; name: string; hostName: string }[];
  /** The invitation this login signed up with, not taken up yet (CO-2). Absent on older servers. */
  savedInvitation?: { token: string; host_name: string; collective_name: string | null } | null;
}

export interface VenueSearchResult {
  name: string;
  slug: string;
  eligible: boolean;
  reason: string | null;
  /** The shared page's public name, on a venue found from a pasted `/book/c/...` address (CQ-09). */
  collective_name?: string | null;
  /** The venue's town, when its Profile address gives one (CQ-07). */
  town?: string | null;
}
export interface VenueSearchResponse {
  results: VenueSearchResult[];
  truncated: boolean;
  /** How the search read the input (CQ-09): a pasted address finds exact matches only. Absent on older servers. */
  query_kind?: 'address' | 'name';
}

/** The live link between this venue and the one looked up (CQ-17). */
export interface VenueLookupLink {
  id: string;
  state: 'full' | 'not_full' | 'their_request' | 'my_request';
  requested_at: string | null;
}

/** The collective this venue is already in, which a new link cannot start another beside (CQ-17.7). */
export interface RequesterCollective {
  id: string;
  name: string;
  role: 'host' | 'member' | 'invited';
}

export type VenueLookupResponse =
  | { found: false }
  | {
      found: true;
      eligible: boolean;
      name: string;
      slug: string;
      reason: string | null;
      /** An accepted or suspended link already exists between the two venues. */
      alreadyLinked?: boolean;
      /** Present when asked with `&collective=1`: the venue's standing for a collective the caller would host. */
      collective?: CollectiveStandingResult;
      /** CQ-17. All three absent on older servers. */
      link?: VenueLookupLink | null;
      requester_collective?: RequesterCollective | null;
      same_collective?: boolean;
      /** The collective that venue hosts, when this one is in none and could join it (CO-2). Absent on older servers. */
      ask_to_join?: { name: string } | null;
    };

export interface InviteCreateResponse {
  url: string;
  qrDataUrl: string | null;
  expiresAt: string;
  venueName: string;
}

export type InviteVerifyResponse =
  | { valid: false; reason: 'invalid' | 'expired' | 'misconfigured' }
  | {
      valid: true;
      self: boolean;
      venueName: string;
      venueSlug: string;
      eligible: boolean;
      reason: string | null;
    };

export interface MyCalendarsResponse {
  calendars: { id: string; name: string }[];
}

export interface LinkResponse {
  link: AccountLinkView | null;
  /** After an accept that also joined (or tried to join) the proposed collective (web plan L5). */
  collective?: { id: string; name: string; joined: boolean; error?: string } | null;
  /** After an accept that also asked the other venue to join the collective this one hosts (CO-14). */
  invited_to?: InviteOutcome | null;
}

// ---------------------------------------------------------------------------
// Audit log (§2.4)
// ---------------------------------------------------------------------------

export type AuditActionType =
  | 'viewed_calendar'
  | 'viewed_booking'
  | 'created_booking'
  | 'edited_booking'
  | 'cancelled_booking'
  | 'deleted_booking';

export interface AccountLinkAuditEntry {
  id: string;
  createdAt: string;
  actionType: string;
  actionLabel: string;
  actingVenue: string;
  owningVenue: string;
  actingUser: string | null;
  resourceType: string | null;
  resourceId: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
}

export interface AuditResponse {
  entries: AccountLinkAuditEntry[];
  users: { id: string; name: string }[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AuditFilters {
  page?: number;
  pageSize?: number;
  action?: AuditActionType | '';
  from?: string | null;
  to?: string | null;
  actingUserId?: string | null;
}

// ---------------------------------------------------------------------------
// Linked calendar (§2.5)
// ---------------------------------------------------------------------------

export type LinkedBookingStatus =
  | 'Pending'
  | 'Booked'
  | 'Confirmed'
  | 'Seated'
  | 'Completed'
  | 'No-Show'
  | 'Cancelled';

export interface LinkedPractitioner {
  id: string;
  name: string;
  isActive: boolean;
  workingHours?: unknown;
  /**
   * Everything the owner's own diary resolves this calendar's hours from
   * (schedule periods, rota, days off, per-date hours, breaks), web SB-39.
   * Absent from an older feed; readers fall back to `workingHours`.
   */
  schedule?: CalendarScheduleRow;
}

/**
 * The owner venue's own hours context, so a linked column is drawn as its
 * owner draws it (web `LinkedVenueHours`, spec §8.2 amended 2026-09-19).
 */
/**
 * Time the owner blocked by hand on one of its calendars, times only (web
 * `LinkedCalendarBlock`, collective report 3 Dec 2026): the reason is the
 * owner's own note and never leaves its business.
 */
export interface LinkedCalendarBlock {
  id: string;
  calendarId: string;
  date: string;
  /** HH:mm */
  start: string;
  /** HH:mm */
  end: string;
}

export interface LinkedVenueHours {
  openingHours: OpeningHours | null;
  /** Venue-wide closures and amended hours (`availability_blocks` with no service). */
  venueWideBlocks: VenueWideBlock[];
  /** Leave on the linked calendars over the requested range, with its Label (no notes). */
  leavePeriods: LeavePeriodInput[];
}

export interface LinkedService {
  id: string;
  name: string;
  durationMinutes?: number;
  bufferMinutes?: number;
  processingTimeBlocks?: unknown;
  colour?: string;
  pricePence?: number | null;
  isActive?: boolean;
  /**
   * The service's options with their own processing patterns (web #176). A
   * linked booking carries no snapshot, so a partner column reads its gaps
   * from these; see `patternLookupFromLinkedServices`.
   */
  variants?: { id: string; name: string; processingTimeBlocks?: unknown }[];
}

export interface LinkedResource {
  id: string;
  name: string;
  displayOnCalendarId: string;
  minBookingMinutes: number;
  maxBookingMinutes: number;
  slotIntervalMinutes: number;
  isActive: boolean;
  availabilityHours: unknown;
  availabilityExceptions?: unknown;
}

export interface LinkedBooking {
  id: string;
  practitionerId: string | null;
  bookingDate: string;
  bookingTime: string;
  bookingEndTime: string | null;
  status: string;
  guestName: string | null;
  serviceName: string | null;
  /** action != 'none' && visibility != 'time_only'. */
  editable: boolean;

  // full_details only
  partySize?: number;
  bookingModel?: string | null;
  source?: string | null;
  depositStatus?: string;
  depositAmountPence?: number | null;
  specialRequests?: string | null;
  internalNotes?: string | null;
  clientArrivedAt?: string | null;
  guestAttendanceConfirmedAt?: string | null;
  staffAttendanceConfirmedAt?: string | null;
  estimatedEndTime?: string | null;
  guestId?: string | null;
  guestEmail?: string | null; // only when pii granted
  guestPhone?: string | null; // only when pii granted
  appointmentServiceId?: string | null;
  serviceItemId?: string | null;
  serviceVariantId?: string | null;
  resourceId?: string | null;
  calendarId?: string | null;
  practitionerIdRaw?: string | null;
  experienceEventId?: string | null;
  classInstanceId?: string | null;
  eventSessionId?: string | null;
  /**
   * A visit's services each draw their own bar (web #187); the group id is
   * what lets the grid chip them "Visit 1/2" and colour them alike. A party's
   * rows carry a person label and are not a visit. camelCase on this feed.
   */
  groupBookingId?: string | null;
  /** A visit across businesses (web split-visit plan 8.8); full-details links only. */
  linkedVisitId?: string | null;
  personLabel?: string | null;
}

export interface LinkedVenueCalendar {
  venueId: string;
  venueName: string;
  venueTimezone?: string;
  linkId: string;
  visibility: LinkCalendarVisibility;
  action: LinkActionLevel;
  pii: boolean;
  practitioners: LinkedPractitioner[];
  services: LinkedService[];
  resources: LinkedResource[];
  bookings: LinkedBooking[];
  /** Classes / ticketed events / resource bookings shells (full_details only). */
  scheduleBlocks?: ScheduleBlockDTO[];
  /** The owner venue's hours context; absent from an older feed. */
  hours?: LinkedVenueHours;
  /** Time blocked by hand on the shared calendars, without its reason; absent from an older feed. */
  manualBlocks?: LinkedCalendarBlock[];
}

export interface LinkedCalendarResponse {
  date?: string;
  from: string;
  to: string;
  venues: LinkedVenueCalendar[];
}

export interface LinkedBookingCreatePayload {
  ownerVenueId: string;
  guestId: string;
  /**
   * Both REQUIRED (web's H38 fix, `linkedBookingCreateSchema`).
   *
   * They were optional here because they were optional on the server — and that
   * was the vulnerability, not a convenience. Every guard in the create route
   * was conditional on them (calendar-belongs-to-owner, service-belongs-to-owner,
   * overlap/working-hours), while `linked_apply_booking_insert` wrote the row
   * regardless. Omitting either put an unvalidated booking on a partner's diary,
   * and a row with no calendar escapes calendar scoping altogether because
   * `link_calendar_allows` returns true for a NULL calendar.
   *
   * Sending `null` is now a 400. Whoever builds the app's linked-booking create
   * UI must gate Save on both being chosen — do not restore `|| null`.
   */
  practitionerId: string;
  appointmentServiceId: string;
  bookingDate: string; // YYYY-MM-DD
  bookingTime: string; // HH:MM(:SS)
  bookingEndTime?: string;
  partySize?: number;
  specialRequests?: string;
}

export interface LinkedBookingChangePayload {
  bookingId: string;
  changes: {
    booking_date?: string;
    booking_time?: string;
    booking_end_time?: string;
    practitioner_id?: string | null;
    appointment_service_id?: string | null;
    status?: LinkedBookingStatus;
    special_requests?: string | null;
    dietary_notes?: string | null;
  };
  /**
   * A cancel's answer to "Who cancelled?" (web R1125-F4): 'business' releases the card hold and
   * refunds a deposit paid online in full; 'client', or absent, cancels as before.
   */
  cancelled_by?: 'client' | 'business';
}

export interface LinkedGuestsResponse {
  guests: { id: string; name: string; email: string | null }[];
}

// ---------------------------------------------------------------------------
// Owner-venue context roster (mobile-only — drives the venue switcher)
// ---------------------------------------------------------------------------

/** A linked venue the current staff can act on (derived from accepted links). */
export interface LinkedVenueSummary {
  venueId: string;
  venueName: string;
  linkId: string;
  /** What I can do to this venue's data. */
  grant: LinkGrant;
}

// ---------------------------------------------------------------------------
// Per-venue email notification prefs for cross-venue activity (web §17.4)
// ---------------------------------------------------------------------------

/** Which cross-venue write events email this venue. In-app rows are unaffected. */
export type LinkedNotificationCategory = 'cancel' | 'reschedule' | 'create' | 'notes';

export type LinkedNotificationPrefs = Record<LinkedNotificationCategory, boolean>;

/** All categories default OFF — opt-in, matching the web. */
export const DEFAULT_LINKED_NOTIFICATION_PREFS: LinkedNotificationPrefs = {
  cancel: false,
  reschedule: false,
  create: false,
  notes: false,
};

/** Stable display order + copy for the toggle rows. */
export const LINKED_NOTIFICATION_ROWS: { key: LinkedNotificationCategory; label: string }[] = [
  { key: 'create', label: 'Creates a new booking' },
  { key: 'reschedule', label: 'Reschedules a booking' },
  { key: 'cancel', label: 'Cancels a booking' },
  { key: 'notes', label: 'Edits booking notes or service' },
];

/** Merge a stored (possibly partial / malformed) prefs blob over the defaults. */
export function resolveLinkedNotificationPrefs(raw: unknown): LinkedNotificationPrefs {
  const out: LinkedNotificationPrefs = { ...DEFAULT_LINKED_NOTIFICATION_PREFS };
  if (raw && typeof raw === 'object') {
    const bag = raw as Record<string, unknown>;
    for (const key of Object.keys(out) as LinkedNotificationCategory[]) {
      if (typeof bag[key] === 'boolean') out[key] = bag[key] as boolean;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Staff booking for a venue collective (web 2026-09-04)
// ---------------------------------------------------------------------------

/**
 * The live venue collective the caller's venue books for as one business, as
 * `GET /api/venue/staff-collective` answers it.
 */
export interface StaffCollectiveSummary {
  id: string;
  name: string;
  host_venue_id: string;
  /** Active member venue ids, the caller's own included. */
  member_venue_ids: string[];
  /** Every active people calendar of the eligible members: any of them books through the collective. */
  calendar_ids: string[];
}

export interface StaffCollectiveResponse {
  /** Null when the venue books for itself (no live collective, or pairwise links only). */
  collective: StaffCollectiveSummary | null;
}
