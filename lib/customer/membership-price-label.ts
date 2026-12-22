import { formatPence } from '@/lib/format';

/**
 * What a membership costs and how often, for the customer to see BEFORE they give a card (UX audit
 * AS-5; the web's `lib/class-commerce/membership-price-label.ts`). The server reads it from Stripe and
 * sends null when it cannot; an older server sends nothing.
 */
export interface MembershipPrice {
  amount_pence: number;
  currency: string;
  interval: 'day' | 'week' | 'month' | 'year';
  interval_count: number;
}

/** "£25.00 a month", "£60.00 every 3 months". */
export function membershipPriceLabel(price: MembershipPrice): string {
  const amount = formatPence(price.amount_pence, price.currency);
  const n = price.interval_count > 0 ? price.interval_count : 1;
  return n === 1 ? `${amount} a ${price.interval}` : `${amount} every ${n} ${price.interval}s`;
}
