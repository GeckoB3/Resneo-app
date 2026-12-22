import { useEffect, useState } from 'react';

import type { GuestDetails } from '@/components/booking-wizard/GuestDetailsForm';

type Contact = Pick<GuestDetails, 'email' | 'phone' | 'guest_id'>;

/** How long the client's details must stay still before the booking is priced with them again. */
export const CONTACT_SETTLE_MS = 600;

/**
 * The client's contact details once typing has paused. The server's quote only needs them to say
 * whether a payment link can reach the client, so asking at every key would be a request for each
 * and would drop the figures on screen back to the app's own until the last answered. A picked
 * client, or one cleared, counts at once.
 */
export function useSettledContact({ email, phone, guest_id }: Contact): Contact {
  const [settled, setSettled] = useState<Contact>({ email, phone, guest_id });
  const same = settled.email === email && settled.phone === phone && settled.guest_id === guest_id;
  const picked = settled.guest_id !== guest_id;
  if (picked) setSettled({ email, phone, guest_id });
  useEffect(() => {
    if (same || picked) return;
    const timer = setTimeout(() => setSettled({ email, phone, guest_id }), CONTACT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [same, picked, email, phone, guest_id]);
  return settled;
}
