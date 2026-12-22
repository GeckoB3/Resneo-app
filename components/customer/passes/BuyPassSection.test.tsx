/** UX audit AS-5: a membership says what it costs and how often before a card is asked for. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockMutate = jest.fn();
jest.mock('@/lib/queries/useCustomerPurchase', () => ({ useCustomerPurchase: () => ({ mutate: mockMutate, isPending: false }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));

import { BuyPassSection, type BuyableProduct } from '@/components/customer/passes/BuyPassSection';

const gold: BuyableProduct = { id: 'm1', name: 'Gold', venue_id: 'v1' };

function show(kind: 'membership' | 'course', product: BuyableProduct) {
  return render(<BuyPassSection heading="H" kind={kind} products={[product]} venues={[{ id: 'v1', name: 'Studio' }]} note="Note" />);
}

beforeEach(() => mockMutate.mockReset());

it('shows the price and how often on the card and in the button', async () => {
  await show('membership', { ...gold, price: { amount_pence: 4500, currency: 'gbp', interval: 'month', interval_count: 1 } });
  expect(screen.getByText('£45.00 a month, taken by the business until you cancel.')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('Buy for £45.00 a month'));
  });
  expect(mockMutate).toHaveBeenCalledWith(expect.objectContaining({ kind: 'membership', productId: 'm1' }), expect.anything());
});

it('says every three months for a price taken that way', async () => {
  await show('membership', { ...gold, price: { amount_pence: 6000, currency: 'eur', interval: 'month', interval_count: 3 } });
  expect(screen.getByText('Buy for €60.00 every 3 months')).toBeTruthy();
});

it.each([
  ['the server could not read the price', { ...gold, price: null }],
  ['an older server sends none', gold],
])('has no Buy button when %s', async (_name, product) => {
  await show('membership', product);
  expect(screen.queryByText(/^Buy/)).toBeNull();
  expect(screen.getByText(/We cannot show this membership's price just now/)).toBeTruthy();
});

it('still sells a course at its one price', async () => {
  await show('course', { ...gold, price_pence: 12000, currency: 'GBP' });
  expect(screen.getByText('Buy for £120.00')).toBeTruthy();
});
