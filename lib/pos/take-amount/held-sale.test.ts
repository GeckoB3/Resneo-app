/** Giving up a card on "Take an amount" (UX audit MO-2): never void money, never leave an unpaid sale. */
jest.mock('@/lib/payments/terminal-sdk', () => ({ getTerminalSdk: () => null }));
const mockFetch = jest.fn();
jest.mock('@/lib/pos/api', () => ({
  ...jest.requireActual('@/lib/pos/api'),
  posFetch: (...args: unknown[]) => mockFetch(...args),
}));

import { ApiError } from '@/lib/api/client';
import { settleHeldSale, voidHeldSale } from '@/lib/pos/take-amount/held-sale';
import { makePayment, makeSale } from '@/lib/pos/test-sale';
import type { PosSale } from '@/types/pos';

const args = { accessToken: 't', saleId: 'sale-1' };
const pending = makeSale({
  version: 4,
  payment_lock_payment_id: 'pay-1',
  payments: [makePayment({ method: 'card_app', status: 'pending' })],
});
const paid = makeSale({ version: 5, status: 'completed', payments: [makePayment({ method: 'card_app' })] });
const cancelled = makeSale({ version: 5, payments: [makePayment({ method: 'card_app', status: 'cancelled' })] });

/** Answers in order; a function throws. */
function answers(...list: (PosSale | Error | object)[]) {
  for (const a of list) {
    if (a instanceof Error) mockFetch.mockRejectedValueOnce(a);
    else mockFetch.mockResolvedValueOnce('number_label' in a ? { sale: a } : a);
  }
}
const calls = () => mockFetch.mock.calls.map(([path, o]) => `${(o as { method?: string }).method ?? 'GET'} ${path}`);

beforeEach(() => mockFetch.mockReset());

describe('settleHeldSale', () => {
  it('ends a card payment still waiting, then says another way of paying is safe', async () => {
    answers(pending, cancelled, cancelled);
    expect(await settleHeldSale(args)).toEqual({ state: 'clear', sale: cancelled });
    expect(calls()[1]).toBe('POST /api/venue/pos/sales/sale-1/payments/pay-1/cancel');
  });

  it('says it was paid when the card had gone through and could not be cancelled', async () => {
    answers(pending, new ApiError('Already paid.', 409, { error: 'Already paid.', code: 'POS_PAYMENT_NOT_PENDING' }), paid);
    expect((await settleHeldSale(args)).state).toBe('paid');
  });

  it('does not know when the payment is still waiting, or the server cannot be asked', async () => {
    answers(pending, new ApiError('offline', 0), pending);
    expect((await settleHeldSale(args)).state).toBe('unknown');
    answers(new ApiError('offline', 0));
    expect((await settleHeldSale(args)).state).toBe('unknown');
  });
});

describe('voidHeldSale', () => {
  it('voids an unpaid sale at its latest version', async () => {
    answers(cancelled, {});
    expect(await voidHeldSale(args)).toBe('voided');
    expect(mockFetch.mock.calls[1]).toEqual([
      '/api/venue/pos/sales/sale-1/void',
      expect.objectContaining({ method: 'POST', body: { version: 5, reason: 'Not taken' } }),
    ]);
  });

  it('never voids a sale that was paid', async () => {
    answers(paid);
    expect(await voidHeldSale(args)).toBe('paid');
    expect(calls()).toEqual(['GET /api/venue/pos/sales/sale-1']);
  });

  it('never voids while a card may still go through', async () => {
    answers(pending, new ApiError('offline', 0), pending);
    expect(await voidHeldSale(args)).toBe('unknown');
    expect(calls().some((c) => c.endsWith('/void'))).toBe(false);
  });

  it('tries once more when the sale changed under it, and not if it was paid meanwhile', async () => {
    const stale = (sale: PosSale) => new ApiError('Changed.', 412, { error: 'Changed.', code: 'POS_SALE_STALE', sale });
    answers(cancelled, stale({ ...cancelled, version: 6 }), {});
    expect(await voidHeldSale(args)).toBe('voided');
    expect(mockFetch.mock.calls[2]![1]).toMatchObject({ body: { version: 6 } });
    mockFetch.mockReset();
    answers(cancelled, stale(paid));
    expect(await voidHeldSale(args)).toBe('paid');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
