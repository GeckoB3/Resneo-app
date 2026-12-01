/**
 * Web R1122-WORD (APP-2): after a "changed a moment ago" refusal the screen reads the venue again,
 * but the "Require sign-in to book" switch only took the venue's value when the screen opened, so
 * it kept showing the old one. It now follows the venue's value when that changes.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement(View, props, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

// Taking payment in person has its own suite (booking-settings.in-person-payments).
jest.mock('@/components/payments/InPersonPayments', () => ({ BookingSettingsPayments: () => null }));
// Treatment records' own switch reads and writes through react-query; its suite covers it. Here a
// marker says only whether the screen shows it, and in which state.
jest.mock('@/components/treatment-records/TreatmentRecordsSwitchCard', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    TreatmentRecordsSwitchCard: ({ enabled }: { enabled: boolean }) =>
      React.createElement(Text, null, `Treatment records switch: ${enabled ? 'on' : 'off'}`),
  };
});

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

// The feature-flags PATCH mutation — the unit under test.
const mockUpdateFlagsAsync = jest.fn((_patch?: unknown) => Promise.resolve({ resolved: {}, raw: {} }));
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useFeatureFlags: () => ({
    data: { calendars: [], any_available_practitioner_config: undefined },
    isLoading: false,
  }),
  useUpdateFeatureFlags: () => ({ mutateAsync: mockUpdateFlagsAsync, isPending: false }),
  useUpdateVenue: () => ({ mutateAsync: jest.fn(() => Promise.resolve({})), isPending: false }),
}));

// Admin venue on an Appointments-plan tier with the waitlist ON (staff_choose),
// so the mode selector renders without first flipping the toggle.
const mockRefetch = jest.fn();
let mockRawFlags: Record<string, unknown>;
let mockRequireLogin = false;
let mockResolvedFlags: Record<string, boolean>;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({
    venue: {
      id: 'venue-1',
      current_user_role: 'admin',
      pricing_tier: 'plus',
      booking_model: 'unified_scheduling',
      active_booking_models: ['unified_scheduling'],
      require_account_login_for_bookings: mockRequireLogin,
      feature_flags: { resolved: mockResolvedFlags, raw: mockRawFlags },
    },
    isLoading: false,
    refetch: mockRefetch,
  }),
}));

import BookingSettingsScreen from '@/app/(app)/manage/booking-settings';

beforeEach(() => {
  mockUpdateFlagsAsync.mockClear();
  mockToast.success.mockClear();
  mockToast.error.mockClear();
  mockResolvedFlags = { waitlist_v2: true };
  mockRawFlags = { waitlist_v2: true, waitlist_config: { mode: 'staff_choose' } };
});

describe('Booking settings: Require sign-in to book follows the venue', () => {
  it('shows the current setting when the venue read changes it', async () => {
    mockRequireLogin = false;
    const view = await render(<BookingSettingsScreen />);
    const toggle = () => screen.getByRole('switch', { name: /Require sign-in to book/ });
    expect(toggle().props.value).toBe(false);
    mockRequireLogin = true;
    await act(async () => {
      view.rerender(<BookingSettingsScreen />);
    });
    expect(toggle().props.value).toBe(true);
  });
});
