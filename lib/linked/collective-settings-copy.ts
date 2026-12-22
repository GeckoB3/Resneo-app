/**
 * What the settings screens say while a venue is live in a collective (web
 * Docs/collective-booking-settings-plan.md §7 and §11, copy ids `cbs.*`, kept word for word with
 * `src/lib/linked-accounts/collective-copy.ts`). The collective decides sign-in, self-reschedule,
 * the waitlist, "Any available" and the staff-first order for every venue in it; the host edits
 * them, members see them read-only; each venue keeps its own payments, hours and messages.
 */

/** The collective block on GET/PATCH /api/venue/feature-flags (web §8). */
export interface FeatureFlagsCollective {
  id: string;
  /** The collective's own name (staff surfaces). */
  name: string;
  /** The name guests see on its page. */
  public_name: string;
  host_venue_name: string;
  is_host: boolean;
  /** The settings it decides: the `feature_flags` keys plus `require_account_login`. */
  controls: string[];
  version: number;
}

export type CollectiveSettingsParams = { collective: string; page: string; host: string };

export function collectiveSettingsParams(c: FeatureFlagsCollective): CollectiveSettingsParams {
  return { collective: c.name, page: c.public_name, host: c.host_venue_name };
}

export const collectiveSettingsCopy = {
  hostBanner: (p: CollectiveSettingsParams) =>
    `You host ${p.collective}. Settings marked ${p.collective} apply to the ${p.collective} page and to online bookings at every business in it.`,
  memberBanner: (p: CollectiveSettingsParams) =>
    `You're part of ${p.collective}, hosted by ${p.host}. Your clients book on the ${p.collective} page. ${p.host} sets the settings marked ${p.collective}.`,
  savedForCollective: (p: CollectiveSettingsParams) => `Saved for ${p.collective}.`,
  setByHost: (p: CollectiveSettingsParams) => `${p.host} sets this for ${p.collective}.`,
  ownKept: (p: CollectiveSettingsParams) =>
    `Your business's own settings are kept and apply again if you leave ${p.collective}.`,
  perVenuePayments: (p: CollectiveSettingsParams) =>
    `Your business's own setting. It applies to payments for bookings with your calendars, including on the ${p.collective} page.`,
  perVenueMessages: (p: CollectiveSettingsParams) =>
    `Your business's own messages. They go to clients booked with your calendars, including on the ${p.collective} page.`,
  perVenueSms: (p: CollectiveSettingsParams) =>
    `Text messages depend on your own plan, including for bookings made on the ${p.collective} page.`,
  perVenueHours: (p: CollectiveSettingsParams) =>
    `Your hours decide when your calendars can be booked, including on the ${p.collective} page.`,
  hostHours: (p: CollectiveSettingsParams) =>
    `Also shown on the ${p.collective} page, for clients. Each business's own hours decide when its calendars can be booked.`,
  hostProfile: (p: CollectiveSettingsParams) =>
    `Your address, phone number and website can also show on the ${p.collective} page. You choose which on your Booking page.`,
  contactHostBody: (host: string) =>
    `The name clients see comes from Name on your booking page above. This page shows ${host}’s address, phone, email and website. Business profile edits them, and your emails and receipts use them too.`,
  contactHostEmailNote:
    'Email is off until you switch it on. Clients who reply to a booking confirmation reach the business they booked with, not this address.',
  contactMemberTitle: 'Your business’s details',
  contactMemberBody:
    'Clients see these under your team’s names and in “You are booking with”, and your emails and receipts use them too. Business profile edits them.',
  contactMemberPageNote: (host: string) =>
    `The top of the page and its About tab show ${host}’s details, and ${host} chooses which.`,
  contactMemberListTitle: 'What the Our locations list shows about you',
  contactMemberListBody:
    'The list is on the page’s About tab when the businesses are at different addresses. Confirmations and emails still include your address, so clients know where to go.',
  appointmentsLocked: (venue: string) =>
    `You cannot switch appointments off while ${venue} is in a collective, because the shared booking page needs them.`,
  timezoneLocked: (p: CollectiveSettingsParams) =>
    `You cannot change your timezone while you are part of ${p.collective}, because every business in it uses the same timezone.`,
  ownPartial: (p: CollectiveSettingsParams & { list: string }) =>
    `Your own page still shows ${p.list}. Everything else is on the ${p.collective} page.`,
  /** After the own-page note: where a member's people on the collective page come from (web `cbs.page.peopleMember`). */
  peopleMember: (p: CollectiveSettingsParams) =>
    `Your people's photos and a few words about them, under Meet the team, also show on the ${p.collective} page, unless ${p.host} has written its own for someone there.`,
  /** The host's (web `cbs.page.peopleHost`). */
  peopleHost: (p: CollectiveSettingsParams) => `Your people on the ${p.collective} page are set in Manage Collective, under Booking page.`,
  yourPeopleTitle: 'Your people on the page',
  yourPeopleBody: (collective: string) =>
    `Each of your people shows on the ${collective} page with the photo and the few words you give them under Meet the team. If the host business writes its own for someone, that version shows instead.`,
  linkCollective: (p: CollectiveSettingsParams & { person: string }) =>
    `While you're in ${p.collective}, share this link. It opens the ${p.collective} page with ${p.person} already chosen. The older link still works.`,
};

/** The own page's status line (web `bp.status.*`, `bp.reason.*`), word for word. */
export function ownPageStatusLine(
  ownPage: {
    status: 'handing_over' | 'partial' | 'showing';
    reason: string | null;
    resting?: boolean;
    still_shows?: string | null;
    own_path?: string | null;
  },
  names: { collective: string; host: string },
): string {
  if (ownPage.resting) {
    return `Your own booking page is resting while you are part of ${names.collective}. Clients who open it go to the ${names.collective} page, and your design comes back if you leave.`;
  }
  if (ownPage.status === 'partial' && ownPage.still_shows && ownPage.own_path) {
    // Web parity: `bp.status.redirectingPartial` (review 14 Dec 2026).
    return `Clients who visit your own booking page are sent to the ${names.collective} page, but your ${ownPage.still_shows} are still bookable at ${ownPage.own_path}.`;
  }
  if (ownPage.status !== 'showing') {
    return `Clients who visit your own booking page are sent to the ${names.collective} page.`;
  }
  const reasons: Record<string, string> = {
    notLive: `the ${names.collective} page is not live yet`,
    noCalendars: `none of your calendars offer a service on the ${names.collective} page yet`,
    paused: `booking is paused on the ${names.collective} page`,
    settingUp: `your services from ${names.host} are still being set up`,
  };
  const reason = reasons[ownPage.reason ?? ''] ?? `the ${names.collective} page is unavailable right now`;
  return `Your own page is showing because ${reason}.`;
}

/** The feature-flags keys the collective decides, as the booking settings screen shows them. */
export const COLLECTIVE_FLAG_ROWS: ReadonlySet<string> = new Set([
  'any_available_practitioner',
  'staff_first_booking_flow',
  'guest_self_reschedule',
  'waitlist_v2',
]);
