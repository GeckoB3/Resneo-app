import { cancelSaleCardPayment } from '@/lib/payments/useSaleCardPayment';
import { posFetch, posPaths, staleSaleFrom } from '@/lib/pos/api';
import type { PosSale, PosSaleResponse } from '@/types/pos';

/**
 * The unpaid sale "Take an amount" makes for a card (UX audit MO-2). A business without Checkout
 * never sees an unpaid sale, so none may be left behind when they give up; and money that did move
 * must never be voided or taken again. Every answer here comes from the server, never from what the
 * phone last thought.
 */

export type HeldSaleState =
  /** Money was taken on it. */
  | { state: 'paid'; sale: PosSale }
  /** Unpaid, with nothing waiting: another way of paying, or a void, is safe. */
  | { state: 'clear'; sale: PosSale }
  /** Already voided: start again with a new one. */
  | { state: 'gone' }
  /** A card may still go through, or the server could not be asked. */
  | { state: 'unknown' };

/** Reads the sale's own answer, cancelling nothing. */
export function heldSaleState(sale: PosSale): HeldSaleState {
  if (sale.status === 'voided') return { state: 'gone' };
  if (sale.payments.some((p) => p.status === 'succeeded')) return { state: 'paid', sale };
  if (sale.payment_lock_payment_id || sale.payments.some((p) => p.status === 'pending')) return { state: 'unknown' };
  return { state: 'clear', sale };
}

async function readSale(accessToken: string, saleId: string): Promise<PosSale> {
  return (await posFetch<PosSaleResponse>(posPaths.sale(saleId), { accessToken })).sale;
}

/**
 * Ends any card payment still waiting on the sale and says where that leaves it. Stripe decides: a
 * payment that already went through cannot be cancelled, and comes back as `paid`.
 */
export async function settleHeldSale(args: { accessToken: string; saleId: string }): Promise<HeldSaleState> {
  try {
    const sale = await readSale(args.accessToken, args.saleId);
    const pending = sale.payments.filter((p) => p.status === 'pending');
    if (pending.length === 0) return heldSaleState(sale);
    for (const payment of pending) await cancelSaleCardPayment({ ...args, paymentId: payment.id });
    return heldSaleState(await readSale(args.accessToken, args.saleId));
  } catch {
    return { state: 'unknown' };
  }
}

/**
 * Gives the sale up: settles it, then voids it. `paid` means the card went through after all, so
 * nothing was voided and the person must be told.
 */
export async function voidHeldSale(args: { accessToken: string; saleId: string }): Promise<'voided' | 'paid' | 'unknown'> {
  const settled = await settleHeldSale(args);
  if (settled.state === 'gone') return 'voided';
  if (settled.state !== 'clear') return settled.state;
  const send = (version: number) =>
    posFetch(posPaths.saleAction(args.saleId, 'void'), {
      accessToken: args.accessToken,
      method: 'POST',
      body: { version, reason: 'Not taken' },
    });
  try {
    await send(settled.sale.version);
    return 'voided';
  } catch (error) {
    const fresh = staleSaleFrom(error);
    if (!fresh) return 'unknown';
    const again = heldSaleState(fresh);
    if (again.state === 'gone') return 'voided';
    if (again.state !== 'clear') return again.state;
    return send(fresh.version).then(
      () => 'voided' as const,
      () => 'unknown' as const,
    );
  }
}
