/**
 * Booking settings, "Manage" on a booking model the app has no screen for (ticketed events, classes,
 * resources): it opens that page of the web dashboard already signed in (AP-8), naming this business
 * (`?site=`, web roles plan §6.2b), and says so through a toast when the phone is offline.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => React.createElement(View, props, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children),
  };
});

jest.mock('@/components/payments/InPersonPayments', () => ({ BookingSettingsPayments: () => null }));
jest.mock('@/components/treatment-records/TreatmentRecordsSwitchCard', () => ({ TreatmentRecordsSwitchCard: () => null }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

const mockOpenWeb = jest.fn((..._a: unknown[]) => Promise.resolve('signed-in'));
jest.mock('@/lib/web/openWebDashboard', () => ({
  ...jest.requireActual('@/lib/web/openWebDashboard'),
  openWebDashboard: (...a: unknown[]) => mockOpenWeb(...a),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok-1' }));

jest.mock('@/lib/queries/useVenueSettings', () => ({
  useFeatureFlags: () => ({ data: { calendars: [], any_available_practitioner_config: undefined }, isLoading: false }),
  useUpdateFeatureFlags: () => ({ mutateAsync: jest.fn(() => Promise.resolve({ resolved: {}, raw: {} })), isPending: false }),
  useUpdateVenue: () => ({ mutateAsync: jest.fn(() => Promise.resolve({})), isPending: false }),
}));

const mockVenueId = '3e1d2c4b-5a69-4788-9a0b-1c2d3e4f5a6b';
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({
    venue: {
      id: mockVenueId,
      current_user_role: 'admin',
      pricing_tier: 'plus',
      booking_model: 'unified_scheduling',
      active_booking_models: ['unified_scheduling', 'event_ticket'],
      require_account_login_for_bookings: false,
      feature_flags: { resolved: {}, raw: {} },
    },
    isLoading: false,
    refetch: jest.fn(),
  }),
}));

import { OPEN_WEB_OFFLINE_MESSAGE } from '@/lib/web/openWebDashboard';

import BookingSettingsScreen from '@/app/(app)/manage/booking-settings';

/** The "Manage" buttons follow the model rows: appointments first, then ticketed events. */
async function pressManageEvents() {
  const manage = screen.getAllByText('Manage');
  expect(manage).toHaveLength(2);
  await act(async () => {
    fireEvent.press(manage[1]!);
  });
}

beforeEach(() => {
  mockOpenWeb.mockClear();
  mockPush.mockClear();
  mockToast.error.mockClear();
});

it('opens the events page on the web, signed in and naming this business', async () => {
  await render(<BookingSettingsScreen />);
  await pressManageEvents();
  expect(mockOpenWeb).toHaveBeenCalledWith(`/dashboard/event-manager?site=${mockVenueId}`, { accessToken: 'tok-1' });
  expect(mockPush).not.toHaveBeenCalled();
});

it('keeps appointments in the app', async () => {
  await render(<BookingSettingsScreen />);
  await act(async () => {
    fireEvent.press(screen.getAllByText('Manage')[0]!);
  });
  expect(mockPush).toHaveBeenCalledWith('/(app)/(tabs)/calendar');
  expect(mockOpenWeb).not.toHaveBeenCalled();
});

it('says so when the phone is offline', async () => {
  mockOpenWeb.mockResolvedValueOnce('offline');
  await render(<BookingSettingsScreen />);
  await pressManageEvents();
  expect(mockToast.error).toHaveBeenCalledWith(OPEN_WEB_OFFLINE_MESSAGE);
});
