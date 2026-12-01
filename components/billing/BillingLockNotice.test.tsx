/**
 * SVC-F1 (web parity, web commit 4267ae90): while the bill has paused changes (`billing_lock` on
 * GET /api/venue), the Services list and the class, event and resource editors say so up front
 * and turn off add and save. The words match the web's.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { VenueBootstrap } from '@/types/venue';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
let mockVenue: Partial<VenueBootstrap> | null = null;
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: mockVenue }) }));

import { BillingLockNotice, BillingLockSaveNote } from '@/components/billing/BillingLockNotice';
import { ServicesCreateActions } from '@/components/services/ServicesCreateActions';

const PAST_DUE =
  'Your last payment did not go through, so changes here are paused until the payment method is updated.';
const ENDED =
  'Your subscription has ended, so you can look around here but changes are paused until you resubscribe.';

function disabledOf(label: string): boolean | undefined {
  return screen.getByLabelText(label).props.accessibilityState?.disabled;
}

beforeEach(() => {
  mockPush.mockReset();
  mockVenue = null;
});

describe('BillingLockNotice', () => {
  it('shows nothing while the plan is paid, or from an older server that does not say', async () => {
    mockVenue = { current_user_role: 'admin', billing_lock: null };
    await render(<BillingLockNotice />);
    expect(screen.queryByTestId('billing-lock-notice')).toBeNull();

    mockVenue = { current_user_role: 'admin' };
    await render(<BillingLockNotice />);
    expect(screen.queryByTestId('billing-lock-notice')).toBeNull();
  });

  it('tells an admin a payment failed and takes them to Plan to update billing', async () => {
    mockVenue = { current_user_role: 'admin', billing_lock: 'past_due' };
    await render(<BillingLockNotice />);
    expect(screen.getByText(PAST_DUE)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Update billing'));
    });
    expect(mockPush).toHaveBeenCalledWith('/manage/plan');
  });

  it('asks anyone who cannot manage billing to ask an admin', async () => {
    mockVenue = { current_user_role: 'staff', billing_lock: 'ended' };
    await render(<BillingLockNotice />);
    expect(screen.getByText(ENDED)).toBeTruthy();
    expect(screen.getByText('Ask an admin to sort out the plan.')).toBeTruthy();
    expect(screen.queryByLabelText('Resubscribe')).toBeNull();

    mockVenue = { current_user_role: 'admin', current_user_billing_payouts_admins: false, billing_lock: 'ended' };
    await render(<BillingLockNotice />);
    expect(screen.queryByLabelText('Resubscribe')).toBeNull();
  });

  it('says why Save is off', async () => {
    mockVenue = { current_user_role: 'admin', billing_lock: 'ended' };
    await render(<BillingLockSaveNote />);
    expect(screen.getByText('Saving is paused until you resubscribe.')).toBeTruthy();
  });
});

describe('Services list actions', () => {
  it('turns off New service and Set up with AI while locked, with the notice above', async () => {
    mockVenue = { current_user_role: 'admin', billing_lock: 'past_due' };
    await render(<ServicesCreateActions canCreate canUseAiSetup onCreate={jest.fn()} onAiSetup={jest.fn()} />);
    expect(screen.getByText(PAST_DUE)).toBeTruthy();
    expect(disabledOf('New service')).toBe(true);
    expect(disabledOf('Set up with AI')).toBe(true);
  });

  it('leaves them on while the plan is paid', async () => {
    mockVenue = { current_user_role: 'admin', billing_lock: null };
    await render(<ServicesCreateActions canCreate canUseAiSetup onCreate={jest.fn()} onAiSetup={jest.fn()} />);
    expect(screen.queryByTestId('billing-lock-notice')).toBeNull();
    expect(disabledOf('New service')).toBe(false);
    expect(disabledOf('Set up with AI')).toBe(false);
  });
});
