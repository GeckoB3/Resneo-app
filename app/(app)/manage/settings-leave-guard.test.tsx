/**
 * The settings screens with a Save button ask before unsaved changes are lost (UX audit AS-2,
 * RE-9): not when nothing changed, yes once something has, and not in the moment after a save
 * before the screen has read the new values back.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentType } from 'react';

let mockWouldAsk = false;
jest.mock('@/lib/navigation/usePreventLeave', () => ({
  usePreventLeave: (prevent: boolean) => {
    mockWouldAsk = prevent;
  },
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ tab: 'general' }),
}));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('@/lib/linked/useLiveCollectiveSettings', () => ({ useLiveCollectiveSettings: () => null }));
jest.mock('@/lib/queries/useSlugAvailable', () => ({ useSlugAvailable: () => ({ isSuccess: false, isError: false }) }));
jest.mock('@/lib/queries/useVenueImageUpload', () => ({
  pickVenueImage: jest.fn(),
  useUploadVenueLogo: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUploadVenueCover: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/queries/usePractitioners', () => ({ usePractitioners: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useBillingStatus', () => ({ useBillingStatus: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useAccountDeletion', () => ({
  useAccountDeletionStatus: () => ({ data: undefined }),
  useCancelAccountDeletion: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/lib/web/useOpenWebDashboard', () => ({ useOpenWebDashboard: () => jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ auth: { refreshSession: jest.fn() } }) }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ signOut: jest.fn() }) }));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
jest.mock('@/components/payments/InPersonPayments', () => ({ BookingSettingsPayments: () => null }));
jest.mock('@/components/manage/BookingPageClosedCard', () => ({ BookingPageClosedCard: () => null }));
jest.mock('@/components/treatment-records/TreatmentRecordsSwitchCard', () => ({ TreatmentRecordsSwitchCard: () => null }));
jest.mock('@/components/manage/CommunicationPreviewSheet', () => ({ CommunicationPreviewSheet: () => null }));
jest.mock('@/components/manage/DeleteAccountSheet', () => ({
  DeleteAccountSheet: () => null,
  formatScheduledDate: () => null,
}));
jest.mock('@/components/manage/AvailabilityBlocksSection', () => ({ AvailabilityBlocksSection: () => null }));
jest.mock('@/components/compliance/ComplianceTemplatesPanel', () => ({ ComplianceTemplatesPanel: () => null }));
jest.mock('@/components/compliance/ComplianceServiceRequirementsPanel', () => ({
  ComplianceServiceRequirementsPanel: () => null,
}));
jest.mock('@/components/manage/OpeningHoursEditor', () => {
  const { Pressable, Text } = require('react-native');
  return {
    OpeningHoursEditor: ({ value, onChange }: { value: object; onChange: (v: unknown) => void }) => (
      <Pressable onPress={() => onChange({ ...value, '1': { periods: [{ open: '10:00', close: '17:00' }] } })}>
        <Text>edit-hours</Text>
      </Pressable>
    ),
  };
});
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

/** A save that goes through; the venue and the queries below never re-read, as before a refetch lands. */
const mockSave = jest.fn();
const mockMutation = {
  isPending: false,
  mutateAsync: (input: unknown) => {
    mockSave(input);
    return Promise.resolve({});
  },
  mutate: (input: unknown, opts?: { onSuccess?: () => void }) => {
    mockSave(input);
    opts?.onSuccess?.();
  },
};
const mockFlags = {
  data: {
    raw: {},
    resolved: { compliance_records_enabled: false },
    calendars: [],
    any_available_practitioner_config: undefined,
  },
  isLoading: false,
  isError: false,
  isRefetching: false,
  refetch: jest.fn(),
};
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useFeatureFlags: () => mockFlags,
  useUpdateFeatureFlags: () => mockMutation,
  useUpdateVenue: () => mockMutation,
  useUpdateOpeningHours: () => mockMutation,
}));
const mockPolicies = {
  data: { appointments_other: {} },
  isLoading: false,
  isError: false,
  isRefetching: false,
  refetch: jest.fn(),
};
jest.mock('@/lib/queries/useCommunications', () => ({
  useCommunicationPolicies: () => mockPolicies,
  useUpdateCommunicationPolicies: () => mockMutation,
  usePreviewCommunication: () => mockMutation,
}));
const mockStaff = { id: 'st-1', role: 'admin', name: 'Amy', email: 'amy@example.com', phone: '07700 900123' };
jest.mock('@/lib/queries/useStaffMe', () => ({
  useStaffMe: () => ({ data: { staff: mockStaff }, isLoading: false }),
}));
jest.mock('@/lib/queries/useTeamMutations', () => ({
  usePatchStaffMe: () => ({
    isPending: false,
    mutateAsync: (input: object) => {
      mockSave(input);
      return Promise.resolve({ staff: { ...mockStaff, ...input } });
    },
  }),
  useChangeOwnPassword: () => mockMutation,
}));
const mockVenue = {
  id: 'v1',
  name: 'Studio One',
  slug: 'studio-one',
  address: 'Studio One, 12 Main Street, Belfast, BT1 1AA',
  timezone: 'Europe/London',
  phone: '07700 900999',
  current_user_role: 'admin',
  pricing_tier: 'plus',
  booking_model: 'unified_scheduling',
  active_booking_models: ['unified_scheduling'],
  owner_booking_notification_enabled: false,
  opening_hours: { '1': { periods: [{ open: '09:00', close: '17:00' }] } },
  location_mode: 'premises',
  address_public: 'full',
  feature_flags: { resolved: {}, raw: {} },
};
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, featureFlags: { resolved: {} }, isLoading: false, refetch: jest.fn() }),
}));

import AccountScreen from '@/app/(app)/manage/account';
import BookingSettingsScreen from '@/app/(app)/manage/booking-settings';
import CommunicationsScreen from '@/app/(app)/manage/communications';
import ComplianceSettingsScreen from '@/app/(app)/manage/compliance-settings';
import BusinessHoursScreen from '@/app/(app)/manage/hours';
import VenueProfileScreen from '@/app/(app)/manage/venue-profile';

const typeOver = (from: string, to: string) => () => {
  fireEvent.changeText(screen.getByDisplayValue(from), to);
};
const flip = (label: string) => () => {
  fireEvent(screen.getByLabelText(label), 'valueChange', true);
};

const screens: [string, ComponentType, () => void, string][] = [
  ['Business hours', BusinessHoursScreen, () => fireEvent.press(screen.getByText('edit-hours')), 'Save opening hours'],
  ['Business profile', VenueProfileScreen, typeOver('Studio One', 'Studio Two'), 'Save changes'],
  ['Communications', CommunicationsScreen, flip('New booking alert'), 'Save changes'],
  ['Booking settings', BookingSettingsScreen, flip('Enable Classes & sessions'), 'Save what you offer'],
  ['Compliance settings', ComplianceSettingsScreen, flip('Enable compliance records'), 'Save settings'],
  ['Account settings', AccountScreen, typeOver('Amy', 'Amy Kelly'), 'Save profile'],
];

beforeEach(() => {
  mockWouldAsk = false;
  mockSave.mockClear();
});

it.each(screens)('%s asks before leaving only while something is unsaved', async (_name, Screen, change, saveLabel) => {
  await render(<Screen />);
  expect(mockWouldAsk).toBe(false);

  await act(async () => change());
  expect(mockWouldAsk).toBe(true);

  await act(async () => {
    fireEvent.press(screen.getByText(saveLabel));
  });
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockWouldAsk).toBe(false);
});

it('asks about a half-typed new password too', async () => {
  await render(<AccountScreen />);
  const [first] = screen.getAllByPlaceholderText(/.+/).filter((n) => n.props.secureTextEntry);
  await act(async () => {
    fireEvent.changeText(first!, 'abc');
  });
  expect(mockWouldAsk).toBe(true);
});
