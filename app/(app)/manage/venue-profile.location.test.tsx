/**
 * Business profile: "Where do you see clients?" and "Show only my town" (FR-4, web parity), with
 * the address each mode needs, sent to the same PATCH /api/venue as the web's Settings.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/lib/linked/useLiveCollectiveSettings', () => ({ useLiveCollectiveSettings: () => null }));
jest.mock('@/components/manage/RecentImportsSection', () => ({ RecentImportsSection: () => null }));
jest.mock('@/lib/queries/useSlugAvailable', () => ({ useSlugAvailable: () => ({ isSuccess: false, isError: false }) }));
jest.mock('@/lib/queries/useVenueImageUpload', () => ({
  pickVenueImage: jest.fn(),
  useUploadVenueLogo: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUploadVenueCover: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
const mockMutateAsync = jest.fn((..._a: unknown[]) => Promise.resolve({}));
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useUpdateVenue: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
let mockVenue: Record<string, unknown>;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, isLoading: false }),
}));

import VenueProfileScreen from '@/app/(app)/manage/venue-profile';

beforeEach(() => {
  mockMutateAsync.mockClear();
  mockVenue = {
    id: 'v1',
    name: 'Studio One',
    slug: 'studio-one',
    address: 'Studio One, 12 Main Street, Belfast, BT1 1AA',
    timezone: 'Europe/London',
    current_user_role: 'admin',
    pricing_tier: 'appointments_plus',
    location_mode: 'premises',
    address_public: 'full',
  };
});

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

async function type(label: string, value: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByDisplayValue(label), value);
  });
}

it('offers the three choices, and "Show only my town" at premises', async () => {
  await render(<VenueProfileScreen />);
  expect(screen.getByText('Where do you see clients?')).toBeTruthy();
  expect(screen.getByText('At my premises')).toBeTruthy();
  expect(screen.getByText('I travel to my clients')).toBeTruthy();
  expect(screen.getByText('Online only')).toBeTruthy();
  expect(screen.getByText('Show only my town on my booking page')).toBeTruthy();
  await press('Online only');
  expect(screen.queryByText('Show only my town on my booking page')).toBeNull();
});

it('saves "town only" as address_public', async () => {
  await render(<VenueProfileScreen />);
  await press('Show only my town on my booking page');
  await press('Save changes');
  expect(mockMutateAsync).toHaveBeenCalledWith({ address_public: 'town' });
});

it('a business that travels needs only its town and postcode, and sends the mode with the parts', async () => {
  await render(<VenueProfileScreen />);
  await press('I travel to my clients');
  await type('12 Main Street', '');
  await press('Save changes');
  expect(mockMutateAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      location_mode: 'mobile',
      // No street, so no building name is added: "Belfast, BT1 1AA" reads as town and postcode.
      address: 'Belfast, BT1 1AA',
      address_parts: { name: '', street: '', town: 'Belfast', postcode: 'BT1 1AA' },
    }),
  );
});

it('at premises, a missing street stops the save with the web sentence', async () => {
  await render(<VenueProfileScreen />);
  await type('12 Main Street', '');
  await press('Save changes');
  expect(mockMutateAsync).not.toHaveBeenCalled();
  expect(
    screen.getByText('Please enter street, town or city, and postcode for your business address.'),
  ).toBeTruthy();
});

it('online needs no address', async () => {
  mockVenue = { ...mockVenue, address: '' };
  await render(<VenueProfileScreen />);
  await press('Online only');
  await press('Save changes');
  expect(mockMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ location_mode: 'online' }));
});

it('reads the saved mode from the venue', async () => {
  mockVenue = { ...mockVenue, location_mode: 'mobile', address: 'Belfast, BT1 1AA' };
  await render(<VenueProfileScreen />);
  expect(screen.getByText('The area you work in')).toBeTruthy();
});

it('an older web (no location_mode in the venue): no location fields, and the address saves as before', async () => {
  const { location_mode: _m, address_public: _a, ...older } = mockVenue;
  mockVenue = older;
  await render(<VenueProfileScreen />);
  expect(screen.queryByText('Where do you see clients?')).toBeNull();
  await type('12 Main Street', '');
  await press('Save changes');
  expect(mockMutateAsync).toHaveBeenCalledWith({ address: 'Belfast, BT1 1AA' });
});
