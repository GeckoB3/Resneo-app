/**
 * Release checklist (live round, 27 Nov 2026): the plan page hid a downgrade refusal. The
 * estimate for a smaller plan is refused (400) when the business has more active calendars than
 * it includes; the card said "Checking the estimated billing adjustment…" for ever and the button
 * stayed on. Like the web, it now says why and the button is off.
 *
 * jest hoists mock factories above imports, so factory-closed vars are `mock*`.
 */
import { render, screen } from '@testing-library/react-native';

const REFUSAL =
  "You can't move to a smaller plan while you have more active calendars than it includes. Deactivate the calendars you don't need, then try again.";

jest.mock('@/lib/queries/useBillingStatus', () => ({
  useAppointmentsPlanChange: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/usePlanPreviews', () => ({
  useAppointmentsPlanPreviews: () => ({
    previews: {
      plus: { amount_due: { formatted: '£0.00' }, proration_total: { formatted: '£5.00' } },
      light: null,
    },
    refusals: { light: mockRefusal() },
  }),
}));
function mockRefusal() {
  return REFUSAL;
}

import { PlanChangeSection } from '@/components/plan/PlanChangeSection';

describe('PlanChangeSection: a refused downgrade says why', () => {
  it('shows the calendars refusal on the smaller plan and turns its button off', async () => {
    await render(
      <PlanChangeSection
        currentTier="appointments"
        planStatus="active"
        hasStripeSubscription
        manageOnWeb={false}
        onManageOnWeb={jest.fn()}
        onChanged={jest.fn()}
      />,
    );
    expect(screen.getByText(REFUSAL)).toBeTruthy();
    expect(screen.queryByText('Checking the estimated billing adjustment…')).toBeNull();
    const light = screen.getByRole('button', { name: 'Downgrade to Light' });
    expect(light.props.accessibilityState?.disabled).toBe(true);
    const plus = screen.getByRole('button', { name: 'Downgrade to Plus' });
    expect(plus.props.accessibilityState?.disabled).toBeFalsy();
  });
});
