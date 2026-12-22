/**
 * "Take an amount" (UX audit MO-2) in the app: the money is never recorded twice, an unpaid sale is
 * never left behind, and closing on an answer that never came asks first.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/lib/network/useIsOffline', () => ({ useIsOffline: () => false }));
jest.mock('@/lib/env', () => ({ isBackendConfigured: () => true, getStripePublishableKey: () => 'pk_test' }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/lib/queries/useVenue', () => ({ useVenue: () => ({ data: { feature_flags: { raw: {}, resolved: {} } } }) }));
const mockVenue = { current_user_role: 'admin' };
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, terminology: { client: 'Client', booking: 'Appointment', staff: 'Stylist' } }),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/components/ui/Sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { DiscardQuestion } = jest.requireActual<typeof import('@/components/ui/DiscardQuestion')>('@/components/ui/DiscardQuestion');
  return {
    Sheet: ({ children, onClose, discardPrompt }: { children: ReactNode; onClose: () => void; discardPrompt?: { visible: boolean } }) =>
      React.createElement(
        View,
        null,
        React.createElement(Pressable, { accessibilityLabel: 'sheet-close', onPress: onClose }),
        children,
        discardPrompt?.visible ? React.createElement(DiscardQuestion, discardPrompt as never) : null,
      ),
  };
});
let mockTerminal = true;
jest.mock('@/lib/payments/terminal-sdk', () => ({ isTerminalSdkAvailable: () => mockTerminal, getTerminalSdk: () => null }));
/** The card screen, with the payment itself under the test's hand. */
const mockCard = jest.fn();
jest.mock('@/lib/payments/useSaleCardPayment', () => ({
  ...jest.requireActual('@/lib/payments/useSaleCardPayment'),
  useSaleCardPayment: () => ({ mutateAsync: mockCard }),
}));
type MockPanel = {
  pay: (kind: string, hooks: object, tip: number) => Promise<unknown>;
  onDone: (r: unknown) => void;
  onFailure: (e: unknown) => void;
  onBack: () => void;
};
jest.mock('@/components/pos/SaleCardCollect', () => {
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CardCollectPanel: ({ pay, onDone, onFailure, onBack }: MockPanel) => (
      <>
        <Pressable accessibilityLabel="tap-card" onPress={() => void pay('tap_to_pay', {}, 0).then(onDone, onFailure)} />
        <Pressable accessibilityLabel="card-back" onPress={onBack} />
        <Text>card-panel</Text>
      </>
    ),
  };
});
const mockFetch = jest.fn();
jest.mock('@/lib/pos/api', () => ({
  ...jest.requireActual('@/lib/pos/api'),
  posFetch: (...args: unknown[]) => mockFetch(...args),
}));

import { TakeAmountSheet } from '@/components/take-amount/TakeAmountSheet';
import { ApiError } from '@/lib/api/client';
import { SaleCardError } from '@/lib/payments/useSaleCardPayment';
import { TAKE_AMOUNT_COPY as copy } from '@/lib/pos/take-amount/copy';
import { makePayment, makeSale } from '@/lib/pos/test-sale';
import type { TakeAmountOptions } from '@/types/pos-take-amount';

const URL = '/api/venue/pos/take-amount';
type Sent = { method?: string; body?: Record<string, unknown> };
let options: TakeAmountOptions;
/** What each POST or sale read answers; the test sets what it needs. */
let onTake: (body: Record<string, unknown>) => unknown;
let onSale: () => unknown;
let onVoid: () => unknown;

const answer = async (value: unknown) => {
  if (value instanceof Error) throw value;
  return value;
};
const took = (over: object = {}) => ({ sale: makeSale({ status: 'completed' }), sale_id: 'sale-1', payment_id: 'pay-1', replayed: false, checkout_on: false, ...over });
const unpaid = makeSale({ version: 3 });
const taken = () => mockFetch.mock.calls.filter(([p, o]) => p === URL && (o as Sent).method === 'POST').map(([, o]) => (o as Sent).body!);
const voids = () => mockFetch.mock.calls.filter(([p]) => String(p).endsWith('/void'));

beforeEach(() => {
  jest.clearAllMocks();
  mockTerminal = true;
  options = {
    checkout_on: false,
    currency: 'GBP',
    max_amount_pence: 100_000,
    default_description: 'Service',
    payment_types: [{ id: 'type-1', name: 'Bank transfer', requires_reference: true }],
    card_on_phone: true,
  };
  onTake = () => took();
  onSale = () => ({ sale: unpaid });
  onVoid = () => ({});
  mockFetch.mockImplementation((path: string, o: Sent) => {
    if (path === URL) return answer(o.method === 'POST' ? onTake(o.body!) : options);
    if (path.endsWith('/void')) return answer(onVoid());
    return answer(onSale());
  });
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
async function open() {
  const onClose = jest.fn();
  const view = await render(
    <QueryClientProvider client={client()}>
      <TakeAmountSheet onClose={onClose} />
    </QueryClientProvider>,
  );
  await screen.findByText(copy.amount);
  return { onClose, view };
}
const press = async (label: string) => {
  await act(async () => {
    fireEvent.press(screen.queryByLabelText(label) ?? screen.getByText(label));
  });
};
async function typeAmount(keys = '45') {
  for (const k of keys) await press(k === '.' ? 'Point' : k);
}
async function toPay() {
  await typeAmount();
  await press(copy.next);
}

it('records cash with the amount and what it was for, and says so', async () => {
  await open();
  await typeAmount('45.5');
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(copy.whatFor), 'Fringe trim');
  });
  await press(copy.next);
  await press('Record £45.50');
  expect(taken()).toEqual([
    { client_request_id: expect.any(String), amount_pence: 4550, channel: 'app', description: 'Fringe trim', payment: { method: 'cash' } },
  ]);
  expect(screen.getByText('£45.50 recorded')).toBeTruthy();
  expect(screen.getByText('Paid in cash. It is in your takings now.')).toBeTruthy();
});

it('records one of their own ways of paying with its reference', async () => {
  await open();
  await toPay();
  await press('Bank transfer');
  await press('Record £45.00');
  expect(screen.getByText(copy.referenceMissing)).toBeTruthy();
  expect(taken()).toHaveLength(0);
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(copy.reference), '1234');
  });
  await press('Record £45.00');
  expect(taken()[0]).toMatchObject({ payment: { method: 'external', payment_type_id: 'type-1', reference: '1234' } });
});

it.each([
  ['a dropped connection', new ApiError('You seem to be offline.', 0)],
  ['a timeout', new ApiError('That took too long.', 408)],
  ['a server error', new ApiError('Something went wrong.', 500, { error: 'Something went wrong.' })],
])('sends the same request again after %s, and warns before closing', async (_name, lost) => {
  const { onClose } = await open();
  await toPay();
  onTake = () => lost;
  await press('Record £45.00');
  expect(screen.getByText(copy.lost)).toBeTruthy();
  // Nothing may change while we do not know.
  expect(screen.queryByText(copy.back)).toBeNull();
  await press('sheet-close');
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByText(copy.closeWarning.title)).toBeTruthy();
  await press(copy.keepOpen);

  onTake = () => took({ replayed: true });
  await press(copy.tryAgain);
  const [first, second] = taken();
  expect(second).toEqual(first);
  expect(screen.getByText('£45.00 recorded')).toBeTruthy();
});

it('still does not know when the retry is refused at the door: the same request goes once more', async () => {
  const { onClose } = await open();
  await toPay();
  onTake = () => new ApiError('You seem to be offline.', 0);
  await press('Record £45.00');
  onTake = () => new ApiError('Please sign in again.', 401, { error: 'Please sign in again.' });
  await press(copy.tryAgain);
  expect(screen.getByText('Please sign in again.')).toBeTruthy();
  await press('sheet-close');
  expect(onClose).not.toHaveBeenCalled();
  await press(copy.keepOpen);
  onTake = () => took({ replayed: true });
  await press(copy.tryAgain);
  expect(new Set(taken().map((b) => b.client_request_id)).size).toBe(1);
});

it('starts a new request after the server refused the first', async () => {
  await open();
  await toPay();
  onTake = () => new ApiError('Ask an admin.', 403, { error: 'Ask an admin.', code: 'POS_PERMISSION_DENIED' });
  await press('Record £45.00');
  expect(screen.getByText('Ask an admin.')).toBeTruthy();
  onTake = () => took();
  await press('Record £45.00');
  const [first, second] = taken();
  expect(second!.client_request_id).not.toBe(first!.client_request_id);
});

it('will not take more than the business allows', async () => {
  await open();
  await typeAmount('1000.01');
  expect(screen.getByText('The most you can take in one go is £1,000.00.')).toBeTruthy();
  await press(copy.next);
  expect(screen.queryByText(copy.howPaid)).toBeNull();
});

it('offers a card only where this phone can take one', async () => {
  mockTerminal = false;
  await open();
  await toPay();
  expect(screen.queryByText(copy.card)).toBeNull();
  expect(screen.getByText(copy.cash)).toBeTruthy();
});

it('with Checkout on, makes the sale and opens it on its payment choices', async () => {
  options = { ...options, checkout_on: true };
  onTake = () => took({ sale: unpaid, payment_id: null, checkout_on: true });
  const { onClose } = await open();
  await typeAmount();
  await press(copy.toCheckout);
  expect(taken()[0]).not.toHaveProperty('payment');
  expect(onClose).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith('/checkout/sale-1?pay=1');
});

describe('a card on this phone', () => {
  beforeEach(() => {
    onTake = (body) => (body.payment ? took() : took({ sale: unpaid, payment_id: null }));
  });
  async function toCard() {
    const opened = await open();
    await toPay();
    await press(copy.card);
    await press('Take £45.00 by card');
    expect(screen.getByText('card-panel')).toBeTruthy();
    return opened;
  }

  it('takes it on the unpaid sale made for it, and leaves nothing to clear', async () => {
    mockCard.mockResolvedValue({ paymentId: 'pay-1' });
    const { onClose } = await toCard();
    onSale = () => ({ sale: makeSale({ status: 'completed', payments: [makePayment({ method: 'card_app' })] }) });
    await press('tap-card');
    expect(mockCard).toHaveBeenCalledWith(expect.objectContaining({ version: 3, amountPence: 4500, tipPence: 0 }));
    expect(screen.getByText('£45.00 taken by card')).toBeTruthy();
    await press(copy.done);
    expect(onClose).toHaveBeenCalled();
    expect(voids()).toHaveLength(0);
  });

  it('voids the unpaid sale when they give up', async () => {
    const { onClose } = await toCard();
    await press('card-back');
    await press('sheet-close');
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(voids()).toHaveLength(1));
  });

  it('takes cash on the same sale after a declined card', async () => {
    mockCard.mockRejectedValue(new SaleCardError('Declined.', 'declined', 'pay-1'));
    await toCard();
    await press('tap-card');
    await press('card-back');
    await press(copy.cash);
    await press('Record £45.00');
    const [sale, cash] = taken();
    expect(cash!.client_request_id).toBe(sale!.client_request_id);
    expect(voids()).toHaveLength(0);
  });

  it('looks an unsure card up, and never offers another way until the server knows', async () => {
    mockCard.mockRejectedValue(new SaleCardError('Unsure.', 'unsure', 'pay-1'));
    const { onClose } = await toCard();
    const waiting = makeSale({ version: 4, payment_lock_payment_id: 'pay-1', payments: [makePayment({ method: 'card_app', status: 'pending' })] });
    onSale = () => ({ sale: waiting });
    await press('tap-card');
    expect(await screen.findByText(copy.checking)).toBeTruthy();
    expect(screen.queryByText(copy.cash)).toBeNull();
    // Closing asks first.
    await press('sheet-close');
    expect(onClose).not.toHaveBeenCalled();
    await press(copy.keepOpen);
    // It went through after all: "It didn't go through" is answered by the server, not by us.
    onSale = () => ({ sale: makeSale({ status: 'completed', payments: [makePayment({ method: 'card_app' })] }) });
    await press(copy.otherWay);
    expect(await screen.findByText('£45.00 taken by card')).toBeTruthy();
    expect(voids()).toHaveLength(0);
  });

  it('reads the sale again for a second card after going back, since the first try moved it on', async () => {
    mockCard.mockRejectedValue(new SaleCardError('Declined.', 'declined', 'pay-1'));
    await toCard();
    await press('tap-card');
    onSale = () => ({ sale: makeSale({ version: 5 }) });
    await press('card-back');
    await press('Take £45.00 by card');
    await press('tap-card');
    expect(mockCard).toHaveBeenLastCalledWith(expect.objectContaining({ version: 5 }));
  });

  it('settles the last try with the server before asking for another card', async () => {
    mockCard.mockRejectedValueOnce(new ApiError('You seem to be offline.', 0));
    await toCard();
    await press('tap-card');
    onSale = () => ({ sale: makeSale({ status: 'completed', payments: [makePayment({ method: 'card_app' })] }) });
    await press('tap-card');
    expect(mockCard).toHaveBeenCalledTimes(1);
    expect(screen.getByText('£45.00 taken by card')).toBeTruthy();
  });

  it('says so when a card went through after they closed', async () => {
    let finish: (v: unknown) => void = () => undefined;
    mockCard.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { view } = await toCard();
    await press('tap-card');
    await press('sheet-close');
    await press(copy.closeAnyway);
    await act(async () => view.unmount());
    onSale = () => ({ sale: makeSale({ status: 'completed', payments: [makePayment({ method: 'card_app' })] }) });
    await act(async () => finish({ paymentId: 'pay-1' }));
    await waitFor(() => expect(mockToast.info).toHaveBeenCalledWith('That card payment did go through. £45.00 was taken.'));
    expect(voids()).toHaveLength(0);
  });
});
