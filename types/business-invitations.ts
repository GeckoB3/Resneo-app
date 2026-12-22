/**
 * Inviting a business that is not on ResNeo yet, and starting a shared booking page (web UX audit
 * CO-2, CO-3, CO-6; Docs/MOBILE_API.md, "Inviting a business"). Every route here is newer than the
 * collectives themselves: an older server answers 404, and one whose table is not there yet answers
 * `available: false`.
 */

/** One invitation this business has sent and nobody has taken up yet. */
export interface BusinessInvitation {
  id: string;
  /** What the inviter typed: often a first name. */
  name: string;
  collective: { id: string; name: string } | null;
  created_at: string;
  last_sent_at: string;
  expires_at: string;
  expired: boolean;
  /** The address the other person opens. */
  url: string;
  /** The words that go with it, address included, ready for the phone's own share sheet. */
  message: string;
  subject: string;
}

/** An invitation just made or sent again, with its picture to scan. */
export interface SendableInvitation extends BusinessInvitation {
  qr_data_url?: string | null;
}

export interface BusinessInvitationsResponse {
  available: boolean;
  /** Set by the app: the server is from before invitations, and before starting a shared page in one step. */
  missing?: boolean;
  max: number;
  /** The collective this business hosts, which a new invitation is for. Null: an invitation to link. */
  collective: { id: string; name: string } | null;
  invitations: BusinessInvitation[];
}

/** What an admin who opens an invitation reads. */
export interface InvitationPreview {
  kind: 'collective' | 'link';
  host_name: string;
  host_slug: string;
  collective: { id: string; name: string } | null;
  /** The business that would take it up. */
  venue_name: string;
  /** `answered`: already taken up, and the invitation to the collective is waiting for an answer. */
  status: 'open' | 'answered' | 'blocked';
  reason: string | null;
}

export type InvitationTaken =
  | { ok: true; next: 'join'; collective_id: string }
  | { ok: true; next: 'link'; host_slug: string };

export interface StartCollectivePayload {
  name: string;
  slug: string;
  /** Booking page addresses (slugs) of businesses on ResNeo. */
  businesses: string[];
  /** Names of people who are not on ResNeo yet. */
  people: string[];
  access_understood: true;
}

export interface NotInvited {
  name: string;
  reason: string;
}

export interface StartedCollective {
  collective: { id: string; name: string; slug: string };
  invited: { name: string; slug: string }[];
  to_send: SendableInvitation[];
  not_invited: NotInvited[];
}

/** The collective this business hosts, which it can ask another to join as it accepts their link (CO-14). */
export interface InviteOnAccept {
  id: string;
  name: string;
  /** Why they cannot be asked yet, in words, or null. */
  blocked: string | null;
}

/** What became of that. */
export interface InviteOutcome {
  id: string;
  name: string;
  invited: boolean;
  error?: string;
}
