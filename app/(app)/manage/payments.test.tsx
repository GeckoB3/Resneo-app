/** Getting paid by clients (UX audit AS-9): a screen that is only about Stripe. */
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()), openAuthSessionAsync: jest.fn() }));

let mockVenue: Record<string, unknown>;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, isLoading: false, refetch: jest.fn() }),
}));
const mockConnect = jest.fn();
let mockStatus: unknown;
let mockPaused = false;
jest.mock('@/lib/queries/useBillingStatus', () => ({
  useStripeConnect: () => ({ data: mockStatus, isLoading: false, isPaused: mockPaused, error: null, refetch: jest.fn() }),
  useStripeConnectLink: () => ({ mutate: mockConnect, isPending: false }),
  useStripeDashboardLink: () => ({ mutate: jest.fn(), isPending: false }),
}));

import { CHARGES_OFF_PAYMENTS_HREF } from '@/components/today/ChargesOffWarningHomeCard';
import { getSetupSteps } from '@/components/today/setup-checklist-steps';
import type { SetupStatus } from '@/lib/queries/useSetupStatus';

import PaymentsScreen from './payments';

it('connects Stripe, with nothing about the ResNeo plan to pay for in the way', async () => {
  mockVenue = { id: 'v1', current_user_role: 'admin', stripe_connected_account_id: null };
  mockStatus = undefined;
  await render(<PaymentsScreen />);
  await fireEvent.press(screen.getByText('Connect Stripe'));
  expect(mockConnect).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Manage billing|Upgrade|subscription/i)).toBeNull();
});

it('never tells a connected business to connect Stripe because it is offline', async () => {
  mockVenue = { id: 'v1', current_user_role: 'admin', stripe_connected_account_id: 'acct_1' };
  mockStatus = undefined;
  mockPaused = true;
  await render(<PaymentsScreen />);
  mockPaused = false;
  expect(screen.getByText(/You seem to be offline/)).toBeTruthy();
  expect(screen.queryByText('Connect Stripe')).toBeNull();
  expect(screen.queryByText(/Not connected/i)).toBeNull();
});

it('is where the set-up checklist and the Today warning go', () => {
  const steps = getSetupSteps({ booking_model: 'unified_scheduling', onboarding_completed: true } as SetupStatus);
  expect(steps.find((s) => s.key === 'stripe_connected')?.route).toBe('/manage/payments');
  expect(CHARGES_OFF_PAYMENTS_HREF).toBe('/manage/payments');
});
