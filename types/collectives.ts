/**
 * Venue Collectives (combined / shared booking pages) — shared types for the app.
 * Ported from the web reference `src/lib/linked-accounts/{collectives,catalogue}.ts`.
 * See Docs/LINKED_VENUES_IMPLEMENTATION_PLAN.md §2.6 / Appendix B.
 */

import type { ContactDisplay, StoredContactDisplay } from '@/lib/booking/contactDisplay';
import type {
  BookingPageCoverCropBox,
  BookingPageImageFraming,
} from '@/lib/booking/bookingPageConfig';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type CollectiveStatus = 'active' | 'dissolved';
export type CollectiveMemberStatus = 'invited' | 'active' | 'left' | 'removed';
export type ServiceGrouping = 'by_practitioner' | 'by_service_type';
export type PageMode = 'directory' | 'unified_catalog';
export type SlugStrategy = 'dedicated' | 'adopt_member';
export type SoloPageBehavior = 'keep_live' | 'redirect';
export type ItemStatus = 'active' | 'archived';
/** Member consent on the commercial terms for its calendars (plan D6). */
export type ProviderApprovalStatus = 'pending' | 'approved' | 'rejected';
/** Link/eligibility-driven bookability of a provider (plan §8). */
export type ProviderStatus = 'active' | 'suspended' | 'removed';
export type PricingDisplay = 'from' | 'fixed' | 'per_provider';

// ---------------------------------------------------------------------------
// Combined-page config (single-venue-grade; merged non-destructively on save)
// ---------------------------------------------------------------------------

export interface BookingTeamProfile {
  bio?: string | null;
  photo?: string | null;
  specialties?: string | null;
  hidden?: boolean;
}

export interface CombinedBookingPageConfig {
  brand_primary?: string | null;
  font_preset?: string | null;
  // Crop framing shares the canonical booking-page types so the single-venue
  // editor's croppers + preview wire in directly (the host editor reuses them).
  logo_crop?: BookingPageImageFraming | null;
  cover_crop_box?: BookingPageCoverCropBox | null;
  cover_photo_url?: string | null;
  cover_full_width?: boolean;
  about?: string | null;
  announcement?: string | null;
  social_links?: { instagram?: string; facebook?: string; tiktok?: string; x?: string } | null;
  gallery?: string[] | null;
  show_services_tab?: boolean;
  show_team_tab?: boolean;
  show_about_tab?: boolean;
  team_profiles?: Record<string, BookingTeamProfile> | null;
  /** Which of the host's contact details the page shows, and where (`lib/booking/contactDisplay`). */
  contact_display?: StoredContactDisplay | ContactDisplay | null;
}

export interface CollectiveBranding {
  logo_url?: string | null;
  primary_colour?: string | null;
  description?: string | null;
}

// ---------------------------------------------------------------------------
// Collective view (returned by GET/POST/PATCH /collectives)
// ---------------------------------------------------------------------------

export interface CollectiveMemberView {
  venueId: string;
  venueName: string;
  /** The venue's own booking-page slug (`/book/{slug}`), the combined page's address when adopted (web 2026-09-05). */
  venueSlug?: string | null;
  status: CollectiveMemberStatus;
  displayOrder: number;
  soloPageBehavior: SoloPageBehavior;
  /** Classes, events or rooms the venue also runs, which stay on its own page (web W20). */
  alsoRuns?: string | null;
  /**
   * Its subscription has lapsed, so the page leaves its calendars out until it is put right (web
   * 2026-11-04): from the daily check or straight from its plan. Absent from older servers.
   */
  lapsed?: boolean;
  /** Its own name, unlabelled, for comparing names (web 2026-11-05). Absent from older servers. */
  ownName?: string;
  /** The name staff in the collective call it by, chosen by it or the host, or null (web 2026-11-05). */
  nameInCollective?: string | null;
}

export interface CollectiveView {
  id: string;
  slug: string;
  name: string;
  status: CollectiveStatus;
  branding: CollectiveBranding;
  serviceGrouping: ServiceGrouping;
  allowAnyPractitioner: boolean;
  pageMode: PageMode;
  slugStrategy: SlugStrategy;
  adoptedVenueId: string | null;
  /** The member the host has asked to use the page address of, until its admin answers (web N38). Optional: older payloads omit it. */
  pendingAdoptedVenueId?: string | null;
  timezone: string | null;
  bookingPageConfig: CombinedBookingPageConfig | null;
  isHost: boolean;
  hostVenueId: string;
  /**
   * `legacy_copies` (service copies), `migrating` or `replicas` (shared services, web W3+). Optional:
   * older payloads omit it, which reads as the older model.
   */
  serviceModel?: 'legacy_copies' | 'migrating' | 'replicas' | string;
  /**
   * The host venue's public contact details and opening hours, exactly what
   * the combined page shows in its header and About tab (web #190). Read-only:
   * they are set in the host's own Profile and Business hours settings.
   * Optional: older payloads omit it.
   */
  hostContact?: {
    phone: string | null;
    /** The host's public email. Only the host itself is sent it. */
    email?: string | null;
    /** The host's sign-in addresses, for the host's own Booking page. */
    loginEmails?: string[];
    websiteUrl: string | null;
    address: string | null;
    /** The host venue's `opening_hours` JSON, keyed "0" (Sun) to "6" (Sat). */
    openingHours: Record<string, unknown> | null;
  };
  /**
   * The collective's "Any available" and staff-first settings, which the combined page follows
   * (named for the host from before the collective had its own settings).
   */
  hostAnyAvailablePractitioner?: boolean;
  hostStaffFirstBookingFlow?: boolean;
  /** The name guests see on the page (web D58). Optional: older payloads omit it. */
  publicName?: string;
  /** Every booking setting the collective decides, resolved (web collective booking settings plan). */
  bookingSettings?: {
    requireAccountLogin: boolean;
    guestSelfReschedule: boolean;
    waitlist: boolean;
    waitlistMode: string;
    anyAvailablePractitioner: boolean;
    staffFirstBookingFlow: boolean;
    /** Avoid short gaps: 0 when Off (web 2026-12-14). Absent on older servers. */
    minBookingGapMinutes?: number;
  };
  myVenueId: string;
  myMembershipStatus: CollectiveMemberStatus | null;
  myConfig: {
    visiblePractitionerIds: string[];
    visibleServiceIds: string[];
    allowAnyPractitionerSubstitution: boolean;
    displayOrder: number;
    soloPageBehavior: SoloPageBehavior;
  } | null;
  members: CollectiveMemberView[];
  activeMemberCount: number;
  /** When the collective lost its host and is waiting for one (web W7). */
  pausedAt?: string | null;
  /** When an ended collective ended, for its Dissolved row. Not sent by the server yet (CQ-10.11). */
  dissolvedAt?: string | null;
  /** A move of hosting in progress (web W7). */
  pendingHost?: { venueId: string; venueName: string; transferAt: string | null } | null;
}

// ---------------------------------------------------------------------------
// Catalogue (builder) views
// ---------------------------------------------------------------------------

export interface CatalogueProviderView {
  id: string;
  itemId: string;
  venueId: string;
  venueName: string;
  sourceServiceId: string;
  sourceServiceName: string | null;
  practitionerId: string | null;
  practitionerName: string | null;
  effectivePricePence: number | null;
  effectiveDurationMinutes: number | null;
  status: ProviderStatus;
  sourceLive: boolean;
  /**
   * Where this venue's copy stands against the offering's origin (web #187
   * service sync, #190 drift on every copy). `none` for the origin's own
   * service, an unrelated service, or a database without the sync columns.
   * `inStep` compares duration, buffer, processing periods and options; for an
   * `independent` copy it is drift information only. Optional: older payloads
   * omit it, and the builder then shows no sync state.
   */
  sync?: {
    state: 'none' | 'independent' | 'linked' | 'customised';
    originVenueName: string | null;
    inStep: boolean | null;
  };
}

export interface CatalogueItemView {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  imageUrl: string | null;
  displayOrder: number;
  defaultDurationMinutes: number | null;
  defaultPricePence: number | null;
  pricingDisplay: PricingDisplay;
  allowAnyAvailable: boolean;
  status: ItemStatus;
  providers: CatalogueProviderView[];
  /** The venue the tick copies from: the host's when it provides the offering, else the earliest provider's. */
  originVenueId?: string | null;
  originVenueName?: string | null;
}

export interface CatalogueMemberSource {
  venueId: string;
  venueName: string;
  services: { id: string; name: string; durationMinutes: number | null; pricePence: number | null }[];
  practitioners: { id: string; name: string; services: { id: string; name: string }[] }[];
}

export interface CatalogueManagementView {
  collectiveId: string;
  pageMode: PageMode;
  items: CatalogueItemView[];
  memberSources: CatalogueMemberSource[];
}

// ---------------------------------------------------------------------------
// API payloads
// ---------------------------------------------------------------------------

export interface CreateCollectivePayload {
  name: string;
  slug: string;
  branding?: CollectiveBranding;
  serviceGrouping?: ServiceGrouping;
  allowAnyPractitioner?: boolean;
  inviteVenueIds: string[];
  /** Shared client lists (web 2026-11-15): the Create row switched on. Older servers ignore it. */
  share_clients?: boolean;
}

export interface UpdateCollectivePayload {
  name?: string;
  branding?: CollectiveBranding;
  serviceGrouping?: ServiceGrouping;
  allowAnyPractitioner?: boolean;
  slugStrategy?: SlugStrategy;
  adoptedVenueId?: string | null;
  bookingPageConfig?: CombinedBookingPageConfig;
  logoUrl?: string | null;
  coverPhotoUrl?: string | null;
  /** The name guests see (web D58): a different name, or null for the host's own. */
  publicName?: string | null;
}

export type CollectiveMemberAction =
  | 'invite'
  | 'accept'
  | 'decline'
  | 'leave'
  | 'remove'
  | 'configure'
  | 'transfer_host';

export interface CollectiveMemberActionPayload extends Partial<JoinChoices> {
  action: CollectiveMemberAction;
  venueId?: string;
  /** `accept` on shared services: the join preview's version, with the choices below (web contract 6). */
  consent_version?: string;
  /** `accept`: the two ticks (CO-12). An older server ignores them. */
  consents?: JoinConsents;
  visiblePractitionerIds?: string[];
  visibleServiceIds?: string[];
  allowAnyPractitionerSubstitution?: boolean;
  displayOrder?: number;
  soloPageBehavior?: SoloPageBehavior;
  /** `accept`: the "Share client lists?" answer when the collective offers it (web 2026-11-15, D10). */
  share_clients?: 'share' | 'not_now';
}

export type CatalogueAction =
  | 'create_item'
  /** Bulk add: several member services become offerings in ONE request (web #105). */
  | 'create_items'
  | 'update_item'
  | 'archive_item'
  | 'add_provider'
  | 'remove_provider'
  /** Batch calendar assignment: apply every staged add/remove at once (web #106). */
  | 'set_providers'
  /** Bring one linked/customised copy into step with its origin (`forceSync` for a customised one). Web #187. */
  | 'sync_provider'
  /** A linked copy stops following its origin; its settings stay. Web #187. */
  | 'detach_provider'
  /** Link an independent copy to the origin and update it, add-ons included. Web #187. */
  | 'link_provider'
  /** Link and update every copy of every offering (or of `itemId`) at a non-origin venue. Web #190. */
  | 'sync_all_providers'
  /** Unlink every linked copy of every offering (or of `itemId`); settings untouched. Web #190. */
  | 'unlink_all_providers';

/** One selected member service for the `create_items` bulk add. */
export interface CatalogueBulkAddService {
  name: string;
  venueId: string;
  sourceServiceId: string;
}

/**
 * One staged calendar-assignment change for `set_providers`. `add` needs
 * itemId + venueId + practitionerId; `remove` needs providerId.
 */
export interface CatalogueProviderOp {
  op: 'add' | 'remove';
  itemId?: string;
  venueId?: string;
  practitionerId?: string;
  providerId?: string;
  /**
   * `add` only: the calendar's venue already has a same-named service, and the
   * host said yes to updating it to the origin's shape and keeping it in step
   * (web #190, asked at tick time). A copy the tick creates is in step already.
   */
  sync?: boolean;
}

export interface CatalogueActionPayload {
  action: CatalogueAction;
  /** `create_items` — 1 to 50 selected services (same-named ones merge server-side). */
  services?: CatalogueBulkAddService[];
  /** `set_providers` — 1 to 200 staged add/remove ops applied in one request. */
  ops?: CatalogueProviderOp[];
  itemId?: string;
  name?: string;
  description?: string | null;
  category?: string | null;
  displayOrder?: number;
  defaultDurationMinutes?: number | null;
  defaultPricePence?: number | null;
  pricingDisplay?: PricingDisplay;
  allowAnyAvailable?: boolean;
  imageUrl?: string | null;
  sourceServiceIds?: { venueId: string; sourceServiceId: string }[];
  providerId?: string;
  venueId?: string;
  sourceServiceId?: string;
  practitionerId?: string | null;
  /** `sync_provider`: re-sync a customised copy too (it would otherwise be left alone). */
  forceSync?: boolean;
}

export type PageAssetKind = 'logo' | 'cover' | 'gallery' | 'offering' | 'team';

// ---------------------------------------------------------------------------
// API response wrappers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Joining a shared-services collective (web `replicas/join.ts`, plan contract 6)
// ---------------------------------------------------------------------------

export interface JoinOption {
  id: string;
  name: string;
}

export interface JoinSameName {
  item_id: string;
  host_service_id: string;
  name: string;
  my_service_id: string;
  my_options: JoinOption[];
  host_options: JoinOption[];
}

/** The two things a business agrees to as it joins, one tick each (web `JoinConsents`, CO-12). */
export interface JoinConsents {
  shared_booking_page: boolean;
  client_details: boolean;
}

/** GET /api/venue/collectives/[id]/join: what an invited venue decides before it joins. */
export interface JoinPreview {
  consent_version: string;
  collective_name: string;
  host_name: string;
  /** Why the venue cannot join, in words, or null. */
  blocked: string | null;
  services_to_set_up: number;
  same_name: JoinSameName[];
  own_services: JoinOption[];
  forms: { host_type_id: string; name: string; my_type_id: string }[];
  warnings: { no_stripe_paid_services: number; form_services: number; forms_off: boolean };
  /** The page services whose prices and times the host has locked (web 2026-12-21). Absent on older servers. */
  locked_services?: string[];
  /** The venue's classes, events or rooms in words, which stay on its own page, or null. */
  other_models: string | null;
  /** A pending full-access link from the host stands in for the mesh (web plan L4). */
  pending_link?: boolean;
  /**
   * The venue's link with every venue already in the collective (web 2026-10-28): which are in
   * place, which joining makes, and which hold it up. Absent on older servers.
   */
  links?: LinkNeed[];
  /**
   * Another business in the collective has this venue's name, so the sheet asks what staff there
   * should call it (web 2026-11-05). Absent on older servers.
   */
  name_shared?: boolean;
  /**
   * The collective offers shared client lists, so the last step asks "Share client lists?" and needs
   * an answer (web 2026-11-15, D10). Absent on older servers.
   */
  client_sharing_offered?: boolean;
}

// ---------------------------------------------------------------------------
// The links a venue joining needs (web `collective-invite-links.ts`, 2026-10-28)
// ---------------------------------------------------------------------------

/**
 * Where one link stands, seen from the venue it is read for:
 * - `full`: accepted with full access both ways, so nothing is needed;
 * - `their_request`: the other venue asked (whatever it offered), and this venue has not answered;
 * - `my_request`: this venue asked, and the other venue has not answered yet;
 * - `not_full`: a link in force without full access both ways, or suspended: somebody's choice or
 *   a lapsed subscription, which only Linked venues can change;
 * - `none`: no link.
 * Joining makes every link but `not_full` in the same step as the join (web
 * `collective-join-links.ts`): a request either way is accepted at full access both ways, and a
 * missing link is made.
 */
export type LinkNeedState = 'full' | 'their_request' | 'my_request' | 'not_full' | 'none';

export interface LinkNeed {
  venue_id: string;
  venue_name: string;
  venue_slug: string | null;
  is_host: boolean;
  state: LinkNeedState;
  link_id: string | null;
}

/** GET /api/venue/collectives/link-todos: a venue invited to this venue's collective, and its link with this one. */
export interface InviteeLinkTodo {
  collective_id: string;
  collective_name: string;
  venue_id: string;
  venue_name: string;
  venue_slug: string | null;
  /** Seen from the venue the to-do is for. */
  state: Exclude<LinkNeedState, 'full'>;
  link_id: string | null;
}

/** GET /api/venue/collectives/candidates: a venue the host is linked with, and whether it can join. */
export interface CollectiveCandidate {
  venue_id: string;
  venue_name: string;
  venue_slug: string | null;
  link_id: string;
  standing: 'ok' | 'no_payments' | 'blocked' | 'permissions';
  /** The reason line for `blocked` and `permissions`; the warning for `no_payments`. */
  reason: string | null;
  detail: string | null;
}

/** GET /api/venue/collectives/[id]/invite-check (host): what inviting one venue will take. */
export interface InviteCheck {
  venue: { id: string; name: string; slug: string | null };
  already: 'invited' | 'active' | null;
  standing: { standing: 'ok' | 'no_payments' | 'blocked'; reason: string | null; detail: string | null };
  links: LinkNeed[];
}

/** The venue's answers, as the join and the accept-with-collective bodies carry them. */
export interface JoinChoices {
  same_name_choices: {
    item_id: string;
    choice: 'use_mine' | 'add_new';
    my_service_id?: string;
    option_map?: { my_variant_id: string; host_variant_id: string | null }[];
  }[];
  own_service_choices: { service_id: string; choice: 'ask' | 'park' }[];
  form_choices: { host_type_id: string; choice: 'use_existing' | 'use_theirs'; my_type_id?: string }[];
  /** Turn the venue's forms on once it has joined (web 2026-10-28; older servers ignore it). */
  turn_on_forms?: boolean;
}

/** GET /api/venue/collectives/[id]/same-names (host): members holding a same-named service, by host service id. */
export interface SameNameMatch {
  venue_id: string;
  venue_name: string;
  service_id: string;
}

/** GET /api/venue/collectives/[id]/adoptions (member): questions the host asked and this venue has not answered. */
export interface PendingAdoption {
  item_id: string;
  service_id: string;
  service_name: string;
  requested_at: string;
}

export interface AdoptionsResponse {
  host_name: string;
  collective_name: string;
  adoptions: PendingAdoption[];
}

/** GET /api/venue/collectives/[id]/adoptions/[itemId]: one question, with both sides' options. */
export interface AdoptionReview {
  item_id: string;
  collective_name: string;
  host_name: string;
  service: { id: string; name: string; options: JoinOption[] };
  host_options: JoinOption[];
  /** Each of the member's options, matched to the host's by name where one fits. */
  suggested_map: { my_variant_id: string; host_variant_id: string | null }[];
}

export interface CollectivesListResponse {
  collectives: CollectiveView[];
  /**
   * What this venue's own page does while it is in a shared-services collective (web §6.9):
   * `handing_over` (guests are sent to the collective page), `partial` (it still shows
   * `still_shows`) or `showing` (with `reason`). Null outside one; absent on older servers.
   */
  own_page?: {
    collective_id: string;
    status: 'handing_over' | 'partial' | 'showing';
    reason: string | null;
    still_shows: string | null;
    own_path: string | null;
    /** No guest can reach anything the own page's settings shape. Absent on older servers. */
    resting?: boolean;
  } | null;
}
export interface CollectiveResponse {
  collective: CollectiveView | null;
}
export interface CatalogueResponse {
  catalogue: CatalogueManagementView | null;
  importSources?: unknown[];
  /**
   * GET only (F-2, web 2026-09-23): the people the live combined page shows under
   * "Meet the team", so the page editor lists the same ones. Null when the server
   * could not load it; the PATCH responses leave it out. Either way the editor
   * falls back to building the list from the member calendars.
   */
  team?: { id: string; name: string }[] | null;
}
export interface SlugAvailableResponse {
  available: boolean;
  reason: string | null;
  /** True when the address uses characters outside a-z, 0-9 and hyphens (web `slug-available`). */
  format?: boolean;
}
export interface PageAssetResponse {
  url: string;
}
