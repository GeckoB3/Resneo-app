import type { PosSale } from '@/types/pos';

/** `GET /api/venue/pos/take-amount` (UX audit MO-2; web Docs/MOBILE_API.md). */
export interface TakeAmountOptions {
  checkout_on: boolean;
  currency: string;
  max_amount_pence: number;
  default_description: string;
  payment_types: { id: string; name: string; requires_reference: boolean }[];
  /** The business can take a card on a phone. Whether this phone can is the app's to say. */
  card_on_phone: boolean;
}

export type TakeAmountPayment =
  | { method: 'cash' }
  | { method: 'external'; payment_type_id: string; reference?: string };

/** `POST /api/venue/pos/take-amount`. `sale` is null when the money was recorded but not read back. */
export interface TakeAmountResponse {
  sale: PosSale | null;
  sale_id: string;
  payment_id: string | null;
  replayed: boolean;
  checkout_on: boolean;
}
