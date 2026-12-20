/**
 * Payment wording for the customer side, the same words the web portal uses
 * (C:/Resneo src/components/account/AccountPaymentHistorySection.tsx).
 */

/** Shown beside the amount for a payment that is NOT a plain success, so a refund never reads as money paid. */
export function paymentStatusLabel(status: string): string | null {
  switch (status) {
    case 'succeeded':
      return null;
    case 'refunded':
      return 'Refunded';
    case 'failed':
      return 'Failed';
    case 'pending':
      return 'Pending';
    default:
      return null;
  }
}

/** "deposit" not "card_hold_charge": a purpose in the customer's words. */
export function paymentPurposeLabel(purpose: string | null | undefined): string | null {
  if (!purpose) return null;
  const words = purpose.replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}
