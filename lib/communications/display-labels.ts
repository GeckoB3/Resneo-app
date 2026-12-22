/**
 * Human-readable label for a `communication_logs.message_type` value.
 *
 * Ported verbatim from the web reference
 * ((web repo) src/lib/communications/display-labels.ts) so the booking
 * detail's "SMS / Email guest" log reads identically to the web dashboard.
 */
export function formatCommunicationLogLabel(messageType: string): string {
  const normalized = messageType.replace(/_(email|sms)$/i, '');
  const titles: Record<string, string> = {
    booking_confirmation: 'Booking confirmation',
    deposit_request: 'Deposit payment request',
    deposit_payment_request: 'Deposit payment request',
    deposit_confirmation: 'Deposit confirmation',
    confirm_or_cancel_prompt: 'Ask them to confirm',
    deposit_payment_reminder: 'Deposit payment reminder',
    pre_visit_reminder: 'Reminder',
    booking_modification: 'Booking modification',
    cancellation_confirmation: 'Cancellation confirmation',
    auto_cancel_notification: 'Auto-cancel (deposit or card details missing)',
    custom_message: 'Custom message',
    no_show_notification: 'No-show notification',
    post_visit_thankyou: 'Post-visit thank you',
    reminder_56h_email: 'Ask them to confirm',
    day_of_reminder: 'Reminder',
    day_of_reminder_email: 'Reminder',
    day_of_reminder_sms: 'Reminder',
    reminder_1: 'Reminder',
    reminder_2: 'Reminder',
    post_visit_email: 'Post-visit thank you',
    marketing_bulk: 'Marketing message',
    appointment_waitlist_offer: 'Waitlist offer',
    booking_not_completed: 'Booking not completed',
    owner_booking_notification: 'Notice to the business',
    compliance_form_request: 'Compliance form request',
    compliance_form_reminder: 'Compliance form reminder',
    compliance_record_expiring: 'Compliance record expiring',
    class_credits_purchased: 'Class credits purchased',
    class_credits_expiring: 'Class credits expiring soon',
    class_credits_restored: 'Class credits restored',
    class_course_enrolled: 'Course enrollment confirmed',
    class_course_refunded: 'Course refund',
    class_membership_started: 'Membership started',
    class_membership_renewed: 'Membership renewed',
    class_membership_cancelling: 'Membership cancellation scheduled',
    class_membership_ended: 'Membership ended',
    // Checkout and the online shop (logged with the sale's client since web W2-19, 2026-10-11).
    pos_sale_receipt: 'Receipt',
    pos_refund_receipt: 'Refund receipt',
    pos_pay_link: 'Pay link',
    shop_order_confirmed: 'Order confirmation',
    shop_order_ready_for_collection: 'Order ready to collect',
    shop_order_dispatched: 'Order sent',
    shop_order_delivered: 'Order delivered',
    shop_order_refunded: 'Order refund',
    shop_order_cancelled: 'Order cancelled',
    shop_return_received: 'Return received',
    // Card-hold deposits (§10.3 / §10.2.2). Keyed by the full log type (with
    // channel suffix) so each channel keeps its own label; the normalized
    // lookup above misses these on purpose.
    card_hold_request_email: 'Card request email',
    card_hold_request_sms: 'Card request SMS',
    card_hold_payment_reminder_email: 'Card reminder email',
    card_hold_payment_reminder_sms: 'Card reminder SMS',
    card_hold_charged_email: 'No-show fee receipt',
    // Card on file (web card-on-file-plan §7), keyed by the full log type like the card-hold ones.
    card_on_file_reminder_email: 'Card reminder email',
    card_on_file_reminder_sms: 'Card reminder SMS',
    card_on_file_update_email: 'Card update request',
    card_on_file_stopped_email: 'Card stopped notice',
    card_on_file_inactive_email: 'Unused card notice',
    card_not_you_email: '"Not you" alert to the business',
  };
  if (titles[normalized]) return titles[normalized];
  if (titles[messageType]) return titles[messageType];
  return messageType.replace(/_/g, ' ');
}
