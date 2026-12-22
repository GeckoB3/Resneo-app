/**
 * Waive gives up money the business is owed and cannot be undone, so it asks first and says what
 * happened (UX audit MO-8). Word for word the web's `dashboard/bookings/waive-deposit-copy.ts`:
 * change both together.
 */
export interface WaiveDepositWords {
  guestName: string;
  /** "£20.00", or null when the amount is not known. */
  amount: string | null;
  /** The whole price was asked for up front, so it is a payment, not a deposit. */
  isFullPayment: boolean;
  /** Several services share this deposit, and all of them are let off with it. */
  wholeVisit: boolean;
}

export function waiveDepositQuestion({ guestName, amount, isFullPayment, wholeVisit }: WaiveDepositWords) {
  const word = isFullPayment ? 'payment' : 'deposit';
  // The amount on the card is one service's; a visit's deposit covers several, so it is not named.
  const named = amount && !wholeVisit ? `the ${amount} ${word}` : `the ${word}${wholeVisit ? ' for this visit' : ''}`;
  return {
    title: isFullPayment ? 'Waive the payment?' : 'Waive the deposit?',
    message: `Let ${guestName} off ${named}? They keep the booking and won't be asked to pay it.${
      wholeVisit ? ' Every service waiting for the same deposit is included.' : ''
    }`,
    confirmLabel: amount && !wholeVisit ? `Waive ${amount}` : `Waive ${word}`,
    cancelLabel: 'Keep asking',
  };
}

export function depositWaivedMessage({ guestName, amount, isFullPayment, wholeVisit }: WaiveDepositWords): string {
  const word = isFullPayment ? 'payment' : 'deposit';
  return amount && !wholeVisit
    ? `The ${amount} ${word} is waived. ${guestName} won't be asked to pay it.`
    : `The ${word} is waived. ${guestName} won't be asked to pay it.`;
}
