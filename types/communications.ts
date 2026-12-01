/** A message channel a communication policy can use. */
export type MessageChannel = 'email' | 'sms';

/**
 * POST /api/venue/communication-preview — request body.
 */
export interface CommunicationPreviewRequest {
  lane: CommunicationLane;
  messageKey: CommunicationMessageKey;
  channel: MessageChannel;
  customMessage?: string | null;
}

/**
 * POST /api/venue/communication-preview — response shape.
 */
export interface CommunicationPreviewResponse {
  messageKey: CommunicationMessageKey;
  channel: MessageChannel;
  lane: CommunicationLane;
  subject: string | null;
  html: string | null;
  text: string | null;
  previewSampleKind: string | null;
}

/**
 * GET/PUT /api/venue/communication-policies — the web "Guest communications"
 * surface: a per-message policy map per lane.
 * @see _reference/reserve-ni/src/lib/communications/policies.ts
 */
export type CommunicationLane = 'table' | 'appointments_other';

export type CommunicationMessageKey =
  | 'booking_confirmation'
  | 'confirm_or_cancel_prompt'
  | 'pre_visit_reminder'
  | 'deposit_payment_request'
  | 'deposit_confirmation'
  | 'deposit_payment_reminder'
  | 'card_hold_request'
  | 'card_hold_payment_reminder'
  // Card on file (web card-on-file-plan §7): stored in the same policy map, previewed by the same route.
  | 'card_on_file_reminder'
  | 'card_on_file_update'
  | 'card_on_file_stopped'
  | 'card_on_file_inactive'
  | 'booking_modification'
  | 'cancellation_confirmation'
  | 'auto_cancel_notification'
  | 'no_show_notification'
  | 'post_visit_thankyou'
  | 'custom_message'
  | 'appointment_waitlist_offer';

export interface LaneMessagePolicy {
  enabled: boolean;
  channels: MessageChannel[];
  emailCustomMessage?: string | null;
  smsCustomMessage?: string | null;
  /** Only on timing-controlled messages (e.g. reminders). */
  hoursBefore?: number | null;
  hoursAfter?: number | null;
}

export type LaneCommunicationPolicies = Partial<
  Record<CommunicationMessageKey, LaneMessagePolicy>
>;

/**
 * The POS customer messages a venue can switch off (web `pos-message-switches.ts`, plan §4.23).
 * Stored as `communication_policies.pos`; a missing key is on.
 */
export type PosMessageSwitchKey = 'pos_sale_receipt' | 'pos_refund_receipt' | 'voucher_expiry_reminder';

export type PosMessageSwitches = Record<PosMessageSwitchKey, { enabled: boolean }>;

export interface VenueCommunicationPolicies {
  table?: LaneCommunicationPolicies;
  appointments_other?: LaneCommunicationPolicies;
  /** Checkout message switches; a server before plan §4.23 leaves it out (all on). */
  pos?: PosMessageSwitches;
}
