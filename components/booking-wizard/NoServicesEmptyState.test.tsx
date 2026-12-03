/**
 * AP-2: the "do it on the web" messages became buttons to the app screens that do the job.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
let mockVenue: Record<string, unknown> = {};
const mockRefetch = jest.fn();
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, refetch: mockRefetch }),
}));
const mockStripeMutate = jest.fn();
jest.mock('@/lib/queries/useBillingStatus', () => ({
  useStripeConnectLink: () => ({ mutate: mockStripeMutate, isPending: false }),
}));
const mockOpenStripe = jest.fn((..._a: unknown[]) => Promise.resolve('returned'));
jest.mock('@/lib/payments/stripe-onboarding', () => ({
  openStripeOnboarding: (...a: unknown[]) => mockOpenStripe(...a),
  STRIPE_ONBOARDING_COPY: { expired: 'expired', failed: 'failed' },
}));
const mockInvalidate = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));

import { NoServicesEmptyState, noServicesCopy } from '@/components/booking-wizard/NoServicesEmptyState';
import { OpenClassProductsLink } from '@/components/manage/OpenClassProductsLink';
import { CONNECT_STRIPE_COPY, ConnectStripeNotice } from '@/components/services-setup/ConnectStripeNotice';

beforeEach(() => {
  mockPush.mockClear();
  mockStripeMutate.mockReset();
  mockOpenStripe.mockClear();
  mockVenue = { current_user_role: 'admin' };
});

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

describe('no services to book', () => {
  it('gives an admin a button to Services', async () => {
    await render(<NoServicesEmptyState />);
    await press('Add a service');
    expect(mockPush).toHaveBeenCalledWith('/manage/services');
  });

  it('tells a team member to ask their admin, with no button', async () => {
    mockVenue = { current_user_role: 'staff' };
    await render(<NoServicesEmptyState />);
    expect(screen.getByText('Ask your admin to add a service and link it to your calendar.')).toBeTruthy();
    expect(screen.queryByText('Add a service')).toBeNull();
  });

  it('never mentions the web dashboard', () => {
    for (const role of ['admin', 'staff', null]) {
      expect(JSON.stringify(noServicesCopy(role))).not.toMatch(/web/i);
    }
  });
});

describe('Stripe in the services set-up', () => {
  it('connects Stripe in place for someone who may', async () => {
    mockVenue = { current_user_role: 'admin', current_user_billing_payouts_admins: true };
    mockStripeMutate.mockImplementation((_v: unknown, opts: { onSuccess: (r: { url: string }) => void }) =>
      opts.onSuccess({ url: 'https://connect.stripe.com/x' }),
    );
    await render(<ConnectStripeNotice />);
    await press(CONNECT_STRIPE_COPY.button);
    expect(mockOpenStripe).toHaveBeenCalledWith('https://connect.stripe.com/x');
  });

  it('says who can, without a button, for an admin without the billing switch', async () => {
    mockVenue = { current_user_role: 'admin', current_user_billing_payouts_admins: false };
    await render(<ConnectStripeNotice />);
    expect(screen.getByText(CONNECT_STRIPE_COPY.askOwner)).toBeTruthy();
    expect(screen.queryByText(CONNECT_STRIPE_COPY.button)).toBeNull();
  });
});

describe('class packs in Booking settings', () => {
  it('is a real button to the Class products screen', async () => {
    await render(<OpenClassProductsLink />);
    await press('Open Class products');
    expect(mockPush).toHaveBeenCalledWith('/manage/class-products');
  });
});
