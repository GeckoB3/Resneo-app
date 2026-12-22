/**
 * The Go live card (AP-1, owner decision 5): what is missing, then the currency and Go live.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { SetupStatus } from '@/lib/queries/useSetupStatus';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockCopy = jest.fn().mockResolvedValue(true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockCopy(t) }));
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getWebUrl: () => 'https://web.example.com',
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
const mockReport = jest.fn();
jest.mock('@/lib/metrics/reportActivationEvent', () => ({
  reportActivationEvent: (...args: unknown[]) => mockReport(...args),
}));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

const mockStaff = { data: { staff: { role: 'admin' } } };
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => mockStaff }));

const mockRefetch = jest.fn();
const mockSetup = { data: undefined as Partial<SetupStatus> | undefined, refetch: mockRefetch };
jest.mock('@/lib/queries/useSetupStatus', () => ({ useSetupStatus: () => mockSetup }));

let mockVenue: Record<string, unknown> = {};
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: mockVenue }) }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

type MutateOpts = { onSuccess?: () => void; onError?: (e: unknown) => void; onSettled?: () => void };
let mockOutcome: { ok: true } | { ok: false; error: unknown } = { ok: true };
const mockMutate = jest.fn((_patch: unknown, opts: MutateOpts) => {
  if (mockOutcome.ok) opts.onSuccess?.();
  else opts.onError?.(mockOutcome.error);
  opts.onSettled?.();
});
jest.mock('@/lib/queries/useVenueOnboarding', () => ({
  useUpdateVenueOnboarding: () => ({ mutate: mockMutate, isPending: false }),
}));

import { ApiError } from '@/lib/api/client';
import { GoLiveCard } from '@/components/today/GoLiveCard';

const OPEN = { '1': { periods: [{ open: '09:00', close: '17:00' }] } };

beforeEach(() => {
  mockPush.mockClear();
  mockMutate.mockClear();
  mockRefetch.mockClear();
  mockToast.success.mockClear();
  mockOutcome = { ok: true };
  mockStaff.data = { staff: { role: 'admin' } };
  mockVenue = { currency: 'GBP', opening_hours: OPEN };
  mockSetup.data = {
    is_admin: true,
    onboarding_completed: false,
    profile_complete: true,
    availability_set: true,
    guest_booking_ready: true,
    venue_slug: 'glow-studio',
  };
});

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

it('lists what is still missing, each opening the screen that does it', async () => {
  mockSetup.data = { ...mockSetup.data, profile_complete: false, availability_set: false };
  mockVenue = { currency: 'GBP', opening_hours: null };
  await render(<GoLiveCard />);
  expect(screen.queryByText('Go live')).toBeNull();
  await press('Add a calendar');
  expect(mockPush).toHaveBeenCalledWith('/availability?tab=team');
  await press('Set your opening hours');
  expect(mockPush).toHaveBeenCalledWith('/manage/hours');
  await press('Add your business name and address');
  expect(mockPush).toHaveBeenCalledWith('/manage/venue-profile');
});

it('when ready: says so, shows the currency and that it locks, and goes live', async () => {
  await render(<GoLiveCard />);
  expect(screen.getByText("You're ready to take bookings")).toBeTruthy();
  expect(screen.getByText('Prices will be in pounds (GBP).')).toBeTruthy();
  expect(screen.getByText("This can't be changed once you go live.")).toBeTruthy();
  await press('Go live');
  expect(mockMutate).toHaveBeenCalledWith({ onboarding_completed: true }, expect.anything());
  expect(mockRefetch).toHaveBeenCalled();
  expect(screen.getByText("You're live")).toBeTruthy();
  expect(screen.getByText(/^Clients can now book with you\./)).toBeTruthy();
});

it('once live, stays with the link to copy and the page to open, until Done', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  await render(<GoLiveCard />);
  await press('Go live');
  // The status read back says set-up is finished; the card is still there.
  mockSetup.data = { ...mockSetup.data, onboarding_completed: true };
  await press('Copy link');
  expect(mockCopy).toHaveBeenCalledWith('https://web.example.com/book/glow-studio');
  expect(mockReport).toHaveBeenCalledWith('token', 'booking_link_copied');
  await press('Open my page');
  expect(openURL).toHaveBeenCalledWith('https://web.example.com/book/glow-studio');
  await press('Done');
  expect(screen.toJSON()).toBeNull();
});

it('with no service: asks for one first, keeps the button, and never says clients can book (AS-1)', async () => {
  mockSetup.data = { ...mockSetup.data, guest_booking_ready: false };
  await render(<GoLiveCard />);
  expect(screen.queryByText("You're ready to take bookings")).toBeNull();
  expect(screen.getByText('Add a service first, so there is something to book.')).toBeTruthy();
  await press('Add your first service');
  expect(mockPush).toHaveBeenCalledWith('/manage/services?setup=ai');
  await press('Go live');
  expect(mockMutate).toHaveBeenCalledWith({ onboarding_completed: true }, expect.anything());
  expect(screen.queryByText(/Clients can now book/)).toBeNull();
  expect(screen.getByText(/it is empty\. Add a service so there is something to book/)).toBeTruthy();
});

it('changes the currency before going live', async () => {
  mockVenue = { currency: 'EUR', opening_hours: OPEN };
  await render(<GoLiveCard />);
  expect(screen.getByText('Prices will be in euros (EUR).')).toBeTruthy();
  await press('Use pounds (GBP) instead');
  expect(mockMutate).toHaveBeenCalledWith({ currency: 'GBP' }, expect.anything());
});

it("shows the server's sentence when it refuses (PLAT-27)", async () => {
  const sentence =
    'Add at least one calendar for your team before you finish setting up, so clients have someone to book with.';
  mockOutcome = { ok: false, error: new ApiError(sentence, 400, { error: sentence }) };
  await render(<GoLiveCard />);
  await press('Go live');
  expect(screen.getByText(sentence)).toBeTruthy();
});

it('is not shown once set-up is finished, or to team members', async () => {
  mockSetup.data = { ...mockSetup.data, onboarding_completed: true };
  const first = await render(<GoLiveCard />);
  expect(screen.toJSON()).toBeNull();
  await first.unmount();
  mockSetup.data = { ...mockSetup.data, onboarding_completed: false };
  mockStaff.data = { staff: { role: 'staff' } };
  await render(<GoLiveCard />);
  expect(screen.toJSON()).toBeNull();
});
