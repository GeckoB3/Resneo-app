/** Home's voucher card, the rows of "Also coming up", and what "Still to pay" says (portal review, 20 Dec 2026). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockOpen = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...a: unknown[]) => mockOpen(...a) }));
let mockVenues: unknown[] = [];
jest.mock('@/lib/queries/useCustomerStoredValue', () => ({ useCustomerStoredValue: () => ({ data: { venues: mockVenues } }) }));

import { OutstandingPaymentsCard } from '@/components/customer/OutstandingPaymentsCard';
import { StoredValueCard } from '@/components/customer/StoredValueCard';
import { UpcomingList } from '@/components/customer/UpcomingList';
import type { CustomerHome } from '@/lib/queries/useCustomerHome';

const voucher = {
  id: 'g1', code_last4: '7QK2', initial_pence: 5000, balance_pence: 1500, status: 'active',
  expires_at: null, recipient_name: 'Ada', send_at: null, view_path: '/v/abc_1',
};
const booking = {
  id: 'b-2', venue_id: 'v-1', booking_date: '2099-01-05', booking_time: '09:00:00', status: 'Booked',
  booking_total_price_pence: 4000, amount_paid_pence: 0,
};
const home = (over: object) =>
  ({ venues: [{ id: 'v-1', name: 'The Wharf', currency: 'GBP' }], outstanding_payments: [], upcoming_after_next: [], ...over }) as unknown as CustomerHome;

beforeEach(() => jest.clearAllMocks());

it('shows credit and vouchers in the business currency, and opens the voucher page', async () => {
  mockVenues = [{ venue_id: 'v-1', venue_name: 'The Wharf', currency: 'EUR', credit_pence: 1000, vouchers: [voucher] }];
  await render(<StoredValueCard />);
  expect(screen.getByText('€10.00 credit at The Wharf')).toBeTruthy();
  expect(screen.getByText('€50.00 gift voucher for Ada')).toBeTruthy();
  expect(screen.getByText('€15.00 left · Ending 7QK2')).toBeTruthy();
  await act(async () => { fireEvent.press(screen.getByText('View')); });
  expect(mockOpen).toHaveBeenCalledWith(expect.stringMatching(/\/v\/abc_1$/));
});

it('shows nothing when there is nothing, and never links off our own voucher pages', async () => {
  mockVenues = [];
  const { toJSON } = await render(<StoredValueCard />);
  expect(toJSON()).toBeNull();
  mockVenues = [{ venue_id: 'v-1', venue_name: 'The Wharf', currency: 'GBP', credit_pence: 0, vouchers: [{ ...voucher, view_path: 'https://evil.test/v/x' }] }];
  await render(<StoredValueCard />);
  expect(screen.queryByText('View')).toBeNull();
});

it('opens a booking from "Also coming up"', async () => {
  await render(<UpcomingList home={home({ upcoming_after_next: [booking] })} />);
  await act(async () => { fireEvent.press(screen.getByRole('button')); });
  expect(mockPush).toHaveBeenCalledWith('/booking/b-2');
});

it('says a due deposit can be paid now, and only then', async () => {
  const { rerender } = await render(<OutstandingPaymentsCard home={home({ outstanding_payments: [booking] })} />);
  expect(screen.getByText('You can settle this with the business when you arrive.')).toBeTruthy();
  const due = { ...booking, status: 'Pending', deposit_status: 'Pending', deposit_amount_pence: 1000 };
  await rerender(<OutstandingPaymentsCard home={home({ outstanding_payments: [due] })} />);
  expect(screen.getByText(/Open the booking to pay a deposit that is due/)).toBeTruthy();
});
