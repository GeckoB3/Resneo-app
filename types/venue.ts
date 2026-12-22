import type { BookingPageConfig } from '@/lib/booking/bookingPageConfig';
import type { ComplianceConfig } from '@/lib/compliance/config';
import type { VenueFeatureOffers } from '@/types/pos-switches';
import type { RoleKey, StaffPermissions, StaffRole } from '@/types/staff';

export type { BookingPageConfig };

/** Primary booking models exposed by a venue. */
export type BookingModel =
  | 'table_reservation'
  | 'practitioner_appointment'
  | 'unified_scheduling'
  | 'event_ticket'
  | 'class_session'
  | 'resource_booking';

/** Label overrides for guest/booking/staff copy in the UI. */
export interface VenueTerminology {
  client: string;
  booking: string;
  staff: string;
  area?: string;
}

/**
 * Venue feature-flag keys the app reads or toggles. Retired keys are not
 * listed: `card_hold_deposits` (retired 2026-09-05; card hold is a standard
 * payment option for every venue) is still served as
 * `resolved.card_hold_deposits: true` for compatibility only and must not be
 * read or written.
 */
export type AppointmentsFeatureFlagKey =
  | 'waitlist_v2'
  | 'guest_self_reschedule'
  | 'any_available_practitioner'
  | 'compliance_records_enabled'
  | 'class_commerce_enabled'
  | 'staff_first_booking_flow'
  /**
   * Treatment records (web plan TR3). Switched only through `POST /api/venue/treatment-records/switch`
   * with an acknowledgement: the feature-flags PATCH strips it. An older server leaves it out, which
   * reads as off.
   */
  | 'treatment_records_enabled';

/**
 * Appointment-waitlist mode stored on `feature_flags.waitlist_config.mode`.
 * Mirrors `APPOINTMENT_WAITLIST_MODES` in the web app
 * (`C:\Resneo/src/lib/booking/waitlist-config.ts`).
 */
export type AppointmentWaitlistMode = 'staff_choose' | 'notify_in_order' | 'notify_all';

/** Waitlist config sub-object stored alongside the boolean flags. */
export interface WaitlistConfig {
  mode: AppointmentWaitlistMode;
}

/**
 * Venue-level compliance general settings, persisted on `feature_flags.compliance`.
 * The schema + defaults live in the shared compliance config module (the single
 * source of truth, mirroring the web `complianceConfigSchema`); re-exported here
 * so existing `@/types/venue` import paths keep working. The retired
 * `auto_send_on_booking` toggle is gone (moved to per-requirement online_collection).
 */
export type { ComplianceConfig };
export { DEFAULT_COMPLIANCE_CONFIG } from '@/lib/compliance/config';

/**
 * Raw flags stored on `venues.feature_flags`. The boolean toggles are joined by
 * an intersection with the nested config sub-objects (`compliance`,
 * `waitlist_config`) the web app also stores there, so the booleans keep their
 * keyed-record typing while the configs stay optional.
 */
export type VenueFeatureFlagsRaw = Partial<
  Record<AppointmentsFeatureFlagKey, boolean>
> & {
  /** Venue compliance general settings (spec §3.3). */
  compliance?: ComplianceConfig;
  /** Appointment-waitlist mode config. */
  waitlist_config?: WaitlistConfig;
  /** Avoid short gaps (web Docs/avoid-short-gaps-plan.md): absent when Off. Saving 0 removes it. */
  min_booking_gap?: { minutes: number };
  /** "Send a card request" starts off on staff booking forms (web 17 Dec 2026). Absent: starts on. */
  staff_card_request_off?: boolean;
};

/**
 * Platform-only switches (POS plan D42, replaced by SW1 on 2026-10-11): a venue
 * admin switches them on and off through `POST /api/venue/feature-switches` once
 * ResNeo offers it, and ResNeo from `/super/flags`; the app reads the resolved
 * values here and never writes these keys through the feature flags. `pos_enabled`
 * is Checkout (POS plan §4.20); `pos_gift_vouchers_enabled` is gift vouchers (Pass V) and
 * `pos_loyalty_enabled` loyalty cards (Pass LC), which the web resolves off whenever `pos_enabled`
 * is. An older web deploy does not send a key, which
 * reads as off, so every POS surface stays hidden (§4.22, §13.11).
 */
export type PlatformOnlyFeatureFlagKey =
  | 'pos_enabled'
  | 'pos_gift_vouchers_enabled'
  | 'pos_loyalty_enabled'
  /** The online shop (Pass 6a): Orders in More, and its web row. */
  | 'pos_online_shop_enabled';

/** Env + venue merged flags returned by GET /api/venue. */
export type ResolvedAppointmentsFeatureFlags = Record<
  AppointmentsFeatureFlagKey,
  boolean
> &
  Partial<Record<PlatformOnlyFeatureFlagKey, boolean>> & {
    /** "Send a card request" starts off (web 17 Dec 2026). An older server leaves it out: starts on. */
    staff_card_request_off?: boolean;
  };

export interface VenueFeatureFlagsPayload {
  raw: VenueFeatureFlagsRaw;
  resolved: ResolvedAppointmentsFeatureFlags;
}

/** One open/close period within a day (HH:mm). */
export interface OpeningHoursPeriod {
  open: string;
  close: string;
}

/** One day: closed, or 1–2 service periods. Keys "0" (Sun) … "6" (Sat). */
export type OpeningHoursDay =
  | { closed: true }
  | { closed?: false; periods: OpeningHoursPeriod[] };

export type OpeningHours = Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', OpeningHoursDay>>;

/**
 * Venue payload for auth gate, shell bootstrap and the More/settings pages.
 * Subset of GET /api/venue.
 * @see _reference/reserve-ni/src/app/api/venue/route.ts
 */
export interface VenueBootstrap {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  logo_url: string | null;
  booking_model: BookingModel;
  active_booking_models: BookingModel[];
  enabled_models: BookingModel[];
  pricing_tier: string | null;
  terminology: VenueTerminology | null;
  current_user_role: StaffRole;
  /**
   * The four roles (web roles plan §5.10, A1). An older server leaves these out, which reads as
   * today's admin or staff with every admin power.
   */
  current_user_is_owner?: boolean;
  current_user_role_key?: RoleKey;
  current_user_permissions?: StaffPermissions | null;
  /**
   * True for the owner and for an admin whose "Billing, payouts and admins" switch is on or absent:
   * the plan, billing, payouts, closing the business and acting on other admins (§5.3).
   */
  current_user_billing_payouts_admins?: boolean;
  feature_flags: VenueFeatureFlagsPayload;
  /** Settings fields (present on full GET; optional for older cached payloads). */
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website_url?: string | null;
  /**
   * Google review request on the post-visit thank-you email. The URL is stored
   * canonicalised by the server (see `lib/reviews/google-review-link.ts`); the
   * toggle is off for every existing venue and cannot be turned on without a
   * usable link. Each guest is asked at most once every six months.
   */
  google_review_url?: string | null;
  review_request_enabled?: boolean;
  opening_hours?: OpeningHours | null;
  stripe_connected_account_id?: string | null;
  stripe_subscription_id?: string | null;
  require_account_login_for_bookings?: boolean;
  /**
   * The business has closed its public booking page (web `venues.booking_page_closed`): clients see
   * its contact details and cannot book online; manage links and staff bookings keep working.
   * Absent on older servers.
   */
  booking_page_closed?: boolean;
  /**
   * While the venue is live in a collective, where each person's own link on its page lives (web
   * collective booking settings plan CBS-7): `/book/c/{collective_slug}/{venue slug}/{calendar slug}`.
   * Null outside one; absent on older servers. `calendar_ids` lists this venue's calendars on the
   * collective page, the only ones with a link there (absent on older servers: show for all).
   */
  collective_person_links?: {
    collective_slug: string;
    collective_name: string;
    public_name: string;
    calendar_ids?: string[];
  } | null;
  /**
   * In-person payments (Tap to Pay / Terminal) master switch (§6.7). When false
   * or absent, the app renders NO payment surface and makes no Terminal calls —
   * the frictionless-off hard requirement (§1.3/§3.2).
   */
  in_person_payments_enabled?: boolean;
  /**
   * Derived server-side (§6.6): `in_person_payments_enabled && stripe account
   * connected`. Gates the card options; the connection-token 400 stays the
   * authoritative capability check.
   */
  card_present_ready?: boolean;
  /** What stops card payments in person, or null when nothing does. Absent on a server before 21 Dec 2026. */
  card_present_block?: 'switched_off' | 'no_stripe_account' | 'stripe_not_ready' | null;
  no_show_grace_minutes?: number | null;
  cover_photo_url?: string | null;
  cuisine_type?: string | null;
  plan_status?: string | null;
  /**
   * ResNeo has suspended this account (web Super console, Compliance tab). Every change is refused
   * with 403 `VENUE_SUSPENDED`; the app shows <AccountSuspended/> instead of its screens.
   */
  account_suspended?: boolean;
  /**
   * SVC-F1: the bill has paused changes (`past_due`: a payment failed; `ended`: the plan ended).
   * Editors show a notice and turn off add and save (`lib/billing/venue-billing-lock.ts`).
   */
  billing_lock?: 'past_due' | 'ended' | null;
  /** Email the owner when a new booking comes in (Communications owner-alert). */
  owner_booking_notification_enabled?: boolean;
  /** A separate email for guests: shown on the page, and where replies go. */
  reply_to_email?: string | null;
  /** The addresses people sign in to this venue with, lower case. Sent to admins. */
  login_emails?: string[];
  /** Recipient for the owner booking alert; falls back to the venue email server-side. */
  owner_booking_notification_email?: string | null;
  /** Accent colour (hex) applied to the embeddable booking widget. */
  embed_accent_colour?: string | null;
  /** Price band £/££/£££ (non-appointments venues). */
  price_band?: string | null;
  /** Kitchen digest email (non-appointments venues). */
  kitchen_email?: string | null;
  /**
   * Public booking-page branding blob (colours, fonts, copy, tab visibility,
   * per-service photos). Edited by the in-app booking-page editor; the server
   * re-sanitises + merges it on PATCH /api/venue.
   */
  booking_page_config?: BookingPageConfig | null;
  /**
   * Whether Ask ResNeo is switched on for this venue (web #183, the R27-8
   * answer): the same check the assistant route runs, so a client can hide its
   * entry point instead of leading someone to the unavailable message. Absent
   * on an older deploy, which the More tab reads as "show the row" (the
   * assistant screen still explains a 404).
   */
  assistant_enabled?: boolean;
  /**
   * What this admin is offered to switch on themselves (POS Part 5, SW2): `pos`
   * is Checkout's offer and `pos_door` whether to show its door (the Today
   * card). Sent to admins only and additive, so an older deploy or a team
   * member gets nothing: `posOffer` reads `not_available`, `posOfferDoor` false.
   */
  feature_offers?: Partial<VenueFeatureOffers> | null;
  /** The prompts this admin hid, kept on the staff row (`pos_offer`, `pos_setup`). Admins only. */
  dismissed_prompts?: string[] | null;
  /**
   * Whether this person reaches treatment records here (web plan §5): the feature is on, the venue
   * is on an Appointments plan, and they are an admin or a team member with a calendar. Absent on
   * an older deploy, which reads as no.
   */
  treatment_records_access?: boolean;
  /**
   * While treatment records are switched off (web plan Appendix G): `switch_on` for an admin, who
   * can switch them on from the booking or client, and `ask_admin` for a team member with a
   * calendar. Null or absent shows nothing (feature on, Front desk, hidden, or an older deploy).
   */
  treatment_records_offer?: 'switch_on' | 'ask_admin' | null;
}
