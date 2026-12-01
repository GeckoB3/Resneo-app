/**
 * SVC-F1 (web parity, `EventManagerView.billing-lock.test.tsx`): while the bill has paused changes
 * the event editor says why and its Save is off. The class and resource editors share the same
 * two lines (`BillingLockSaveNote`, `disabled={writesLocked}`).
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
// Render the sheet's children inline (avoids gesture-handler and the modal).
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
// The OS pickers have their own suites.
jest.mock('@/components/ui/DatePickerField', () => ({ DatePickerField: () => null }));
jest.mock('@/components/ui/TimePickerField', () => ({ TimePickerField: () => null }));

const mockMutation = { mutateAsync: jest.fn(), isPending: false };
jest.mock('@/lib/queries/useEventsManage', () => ({
  useCreateEvent: () => mockMutation,
  useUpdateEvent: () => mockMutation,
}));
jest.mock('@/lib/queries/usePractitioners', () => ({
  usePractitioners: () => ({ data: { practitioners: [] } }),
  useCreateHostCalendar: () => mockMutation,
}));
jest.mock('@/lib/queries/useSetupStatus', () => ({
  useSetupStatus: () => ({ data: { stripe_connected: true } }),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
let mockLock: string | null = null;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { timezone: 'Europe/London', current_user_role: 'admin', billing_lock: mockLock } }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

import { EventEditorSheet } from '@/components/events/EventEditorSheet';

describe('EventEditorSheet billing lock', () => {
  it('turns Save off and says why while a payment has failed', async () => {
    mockLock = 'past_due';
    await render(<EventEditorSheet target={{ mode: 'create' }} onClose={jest.fn()} />);
    expect(screen.getByText('Saving is paused until the payment method is updated.')).toBeTruthy();
    expect(screen.getByLabelText('Save').props.accessibilityState?.disabled).toBe(true);
  });

  it('leaves Save on while the plan is paid', async () => {
    mockLock = null;
    await render(<EventEditorSheet target={{ mode: 'create' }} onClose={jest.fn()} />);
    expect(screen.queryByTestId('billing-lock-save-note')).toBeNull();
    expect(screen.getByLabelText('Save').props.accessibilityState?.disabled).toBe(false);
  });
});
