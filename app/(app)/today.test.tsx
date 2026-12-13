/**
 * SetupChecklistCard (Domain 17; web parity FR-6b, FR-7, FR-15 from 2 Dec 2026): render coverage
 * for the onboarding-aware checklist. The step derivation itself is unit-tested in
 * `components/today/setup-checklist-steps.test.ts`; here we verify the card's pinned next step,
 * the required-only progress, the onboarding-vs-complete heading and dismiss affordance, the share
 * row, suggestion taps, and the admin/complete hide rules.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import type { SetupStatus } from '@/lib/queries/useSetupStatus';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush }),
}));
jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
// Announcements have their own tests.
jest.mock('@/components/ui/PlatformAnnouncementBanners', () => ({ PlatformAnnouncementBanners: () => null }));
jest.mock('@/lib/env', () => ({
  ...jest.requireActual('@/lib/env'),
  getWebUrl: () => 'https://web.example.com',
  isBackendConfigured: () => true,
}));
jest.mock('@/lib/sites/useWebDashboardLink', () => ({ useWebDashboardLink: () => (p: string) => p }));

// Render the dismiss-confirmation Sheet's children inline when visible (avoids
// gesture-handler/Modal), matching the pattern in ResourceManagerSheet.test.
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

// The share sheet has its own tests: here it only has to open, and say when the link went out.
jest.mock('@/components/today/ShareBookingLinkSheet', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  return {
    ShareBookingLinkSheet: ({ visible, url, onShared }: { visible: boolean; url: string; onShared: () => void }) =>
      visible
        ? React.createElement(
            View,
            { testID: 'share-sheet' },
            React.createElement(Text, null, url),
            React.createElement(Pressable, { onPress: onShared }, React.createElement(Text, null, 'Mock share')),
          )
        : null,
  };
});

const mockPush = jest.fn();

const mockStaff = { data: { staff: { role: 'admin' } } } as {
  data: { staff: { role: string } } | undefined;
};
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => mockStaff }));

const mockDismiss = { mutate: jest.fn(), isPending: false };
const mockRestore = { mutate: jest.fn(), isPending: false, isError: false };
const mockSnooze = { mutate: jest.fn(), isPending: false };
const mockSetup = { data: undefined as SetupStatus | undefined };
jest.mock('@/lib/queries/useSetupStatus', () => ({
  useSetupStatus: () => mockSetup,
  useDismissSetupChecklist: () => mockDismiss,
  useRestoreSetupChecklist: () => mockRestore,
  useSnoozeSetupStep: () => mockSnooze,
}));

// The bill's lock on the business's changes (web ACC-F6): dismissing is not offered under it.
let mockBillingLock: string | null = null;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { id: 'venue-1', name: 'Studio One', billing_lock: mockBillingLock } }),
}));

// Suggestion taps (server-kept since FR-15) have their own tests.
const mockMarkClicked = jest.fn();
let mockClickedSteps = new Set<string>();
jest.mock('@/lib/queries/useClickedSetupSteps', () => ({
  useSetupChecklistClicks: () => ({ clicked: mockClickedSteps, markClicked: mockMarkClicked }),
}));

import { SetupChecklistCard } from '@/app/(app)/today';

function status(partial: Partial<SetupStatus> = {}): SetupStatus {
  return {
    setup_checklist_dismissed: false,
    onboarding_completed: false,
    profile_complete: false,
    availability_set: false,
    guest_booking_ready: false,
    stripe_connected: false,
    first_booking_made: false,
    is_admin: true,
    booking_model: 'unified_scheduling',
    enabled_models: [],
    secondary_event_catalog_ready: true,
    secondary_class_catalog_ready: true,
    secondary_resource_catalog_ready: true,
    ...partial,
  };
}

async function press(el: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(el);
  });
}

beforeEach(() => {
  mockBillingLock = null;
  mockPush.mockClear();
  mockDismiss.mutate.mockClear();
  mockRestore.mutate.mockClear();
  mockRestore.isError = false;
  mockSnooze.mutate.mockClear();
  mockMarkClicked.mockClear();
  mockStaff.data = { staff: { role: 'admin' } };
  mockSetup.data = undefined;
  mockClickedSteps = new Set<string>();
});

describe('SetupChecklistCard — onboarding incomplete (pinned first-run)', () => {
  it('counts only the required rows, and pins "Add your services" as the next step', async () => {
    // USE venue, profile done: the required rows are profile, calendars, services → 1/3.
    mockSetup.data = status({ profile_complete: true });
    await render(<SetupChecklistCard />);

    expect(screen.getByText('Get your business ready · 1/3')).toBeTruthy();
    expect(screen.getByText('33%')).toBeTruthy();
    expect(screen.getByText('Start with the next step. Steps marked Optional can wait.')).toBeTruthy();
    const next = screen.getByTestId('setup-next-step');
    // The title and its button both say it, as on the web.
    expect(within(next).getAllByText('Add your services')).toHaveLength(2);
    expect(within(next).getByText('Your booking page is empty until you add a service. Moving from another system? The data import sets them up from your files.')).toBeTruthy();
    // Completed step is hidden; the rest are listed.
    expect(screen.queryByText('Business profile')).toBeNull();
    expect(screen.getByText('Team & services')).toBeTruthy();
    // Optional rows say so.
    expect(screen.getAllByText('Optional').length).toBeGreaterThanOrEqual(2);
  });

  it('the next step opens the AI services set-up', async () => {
    mockSetup.data = status({ profile_complete: true });
    await render(<SetupChecklistCard />);
    await press(within(screen.getByTestId('setup-next-step')).getAllByText('Add your services')[1]!);
    expect(mockPush).toHaveBeenCalledWith('/manage/services?setup=ai');
  });

  // Web parity (Phase 2 web, SetupChecklist.tsx): the checklist can be dismissed before onboarding
  // is finished too. It used to be pinned until then in the app only.
  it('offers the dismiss control before onboarding is complete, as the web does', async () => {
    mockSetup.data = status();
    await render(<SetupChecklistCard />);
    await press(screen.getByLabelText('Dismiss setup checklist'));
    expect(screen.getByText('Dismiss the setup steps?')).toBeTruthy();
    await press(screen.getByText('Dismiss setup steps'));
    expect(mockDismiss.mutate).toHaveBeenCalledTimes(1);
  });

  it('honours a dismissal made before onboarding, offering to bring it back', async () => {
    mockSetup.data = status({ setup_checklist_dismissed: true });
    await render(<SetupChecklistCard />);
    expect(screen.queryByText(/Get your business ready/)).toBeNull();
    expect(screen.getByText('Show setup checklist')).toBeTruthy();
  });

  it('does not offer dismissing while the bill locks the business’s changes (web ACC-F6)', async () => {
    mockBillingLock = 'past_due';
    mockSetup.data = status({ onboarding_completed: true, profile_complete: true });
    await render(<SetupChecklistCard />);
    expect(screen.queryByLabelText('Dismiss setup checklist')).toBeNull();
  });

  it('navigates to the step route when a row is pressed', async () => {
    mockSetup.data = status({ profile_complete: true });
    await render(<SetupChecklistCard />);
    await press(screen.getByText('Team & services'));
    expect(mockPush).toHaveBeenCalledWith('/manage/services');
  });
});

describe('payments come early only when services take them', () => {
  const bookable: Partial<SetupStatus> = {
    profile_complete: true,
    availability_set: true,
    guest_booking_ready: true,
    booking_link_shared: false,
    venue_slug: 'studio-one',
  };

  it('Share your booking link is next for a business that takes no online payment', async () => {
    mockSetup.data = status({ ...bookable, takes_online_payments: false });
    await render(<SetupChecklistCard />);
    expect(within(screen.getByTestId('setup-next-step')).getByText('Share your booking link')).toBeTruthy();
  });

  it('Stripe is next for a business whose services ask for a deposit or payment', async () => {
    mockSetup.data = status({ ...bookable, takes_online_payments: true });
    await render(<SetupChecklistCard />);
    expect(within(screen.getByTestId('setup-next-step')).getByText('Stripe payments')).toBeTruthy();
  });
});

describe('Share your booking link (FR-7)', () => {
  it('is a required row only when the server sends booking_link_shared', async () => {
    mockSetup.data = status({ profile_complete: true, booking_link_shared: false, venue_slug: 'studio-one' });
    const first = await render(<SetupChecklistCard />);
    expect(screen.getByText('Share your booking link')).toBeTruthy();
    expect(screen.getByText('Get your business ready · 1/4')).toBeTruthy();
    await first.unmount();

    mockSetup.data = status({ profile_complete: true, venue_slug: 'studio-one' });
    await render(<SetupChecklistCard />);
    expect(screen.queryByText('Share your booking link')).toBeNull();
  });

  it('opens the share sheet with the public address, and ticks once the link goes out', async () => {
    mockSetup.data = status({
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      booking_link_shared: false,
      venue_slug: 'studio-one',
    });
    await render(<SetupChecklistCard />);
    await press(within(screen.getByTestId('setup-next-step')).getByText('Share your link'));
    expect(screen.getByText('https://web.example.com/book/studio-one')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();

    await press(screen.getByText('Mock share'));
    // Counted at once, before the server's next status.
    expect(screen.getByText('The essentials are done. Everything left here is optional.')).toBeTruthy();
    expect(screen.queryByText('Share your link')).toBeNull();
  });
});

describe('SetupChecklistCard — onboarding complete (dismissible)', () => {
  it('shows the "What\'s next" heading, the suggestions and a dismiss control', async () => {
    mockSetup.data = status({ onboarding_completed: true, profile_complete: true });
    await render(<SetupChecklistCard />);

    // The suggestions show, but only the required rows count (web FR-6b).
    expect(screen.getByText("What's next · 1/3")).toBeTruthy();
    expect(screen.getByText('Customise your booking page')).toBeTruthy();
    expect(screen.getByText('Import your clients and appointments')).toBeTruthy();
    expect(screen.getByLabelText('Dismiss setup checklist')).toBeTruthy();
  });

  it('records a suggestion tap through the server-kept store', async () => {
    mockSetup.data = status({ onboarding_completed: true, profile_complete: true });
    await render(<SetupChecklistCard />);
    await press(screen.getByText('Review communications settings'));
    expect(mockMarkClicked).toHaveBeenCalledWith('review_comms');
    expect(mockPush).toHaveBeenCalledWith('/manage/communications');
  });

  it('confirms before dismissing rather than hiding on the first tap', async () => {
    mockSetup.data = status({ onboarding_completed: true, profile_complete: true });
    await render(<SetupChecklistCard />);

    await press(screen.getByLabelText('Dismiss setup checklist'));
    // The X opens a confirmation; nothing is dismissed yet (web #105).
    expect(mockDismiss.mutate).not.toHaveBeenCalled();
    expect(screen.getByText('Dismiss the setup steps?')).toBeTruthy();

    // Web A-5: the confirm says how to bring the checklist back.
    expect(screen.getByText(/To see the checklist again, tap .Show setup checklist. on Today\./)).toBeTruthy();

    await press(screen.getByText('Dismiss setup steps'));
    expect(mockDismiss.mutate).toHaveBeenCalledTimes(1);
  });

  it('hides the card once dismissed, offering to bring it back while steps remain', async () => {
    mockSetup.data = status({ onboarding_completed: true, setup_checklist_dismissed: true });
    await render(<SetupChecklistCard />);
    expect(screen.queryByText(/What's next/)).toBeNull();
    expect(screen.getByText('Show setup checklist')).toBeTruthy();
  });

  it('brings a dismissed checklist back (web QA A-5)', async () => {
    mockSetup.data = status({ onboarding_completed: true, setup_checklist_dismissed: true });
    await render(<SetupChecklistCard />);
    await press(screen.getByText('Show setup checklist'));
    expect(mockRestore.mutate).toHaveBeenCalledTimes(1);
  });

  it('says so when the checklist could not be brought back', async () => {
    mockRestore.isError = true;
    mockSetup.data = status({ onboarding_completed: true, setup_checklist_dismissed: true });
    await render(<SetupChecklistCard />);
    expect(screen.getByText('We could not bring the checklist back. Please try again.')).toBeTruthy();
  });

  it('shows nothing when a dismissed checklist has nothing left to do', async () => {
    mockSetup.data = status({
      onboarding_completed: true,
      setup_checklist_dismissed: true,
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      stripe_connected: true,
      first_booking_made: true,
    });
    // The three post-onboarding prompts are tap-through; mark them all clicked.
    mockClickedSteps = new Set(['customise_booking_page', 'review_comms', 'import_bookings_customers']);
    await render(<SetupChecklistCard />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('SetupChecklistCard — hide rules', () => {
  it('renders nothing for non-admins', async () => {
    mockStaff.data = { staff: { role: 'staff' } };
    mockSetup.data = status();
    await render(<SetupChecklistCard />);
    expect(screen.toJSON()).toBeNull();
  });

  it('renders nothing when every step is complete', async () => {
    mockSetup.data = status({
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      stripe_connected: true,
      first_booking_made: true,
    });
    await render(<SetupChecklistCard />);
    expect(screen.toJSON()).toBeNull();
  });

  it('renders nothing once the only steps left are snoozed', async () => {
    mockSetup.data = status({
      profile_complete: true,
      availability_set: true,
      guest_booking_ready: true,
      setup_checklist_snoozed_keys: ['stripe_connected', 'first_booking_made'],
    });
    await render(<SetupChecklistCard />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('SetupChecklistCard — "Not now" on optional steps', () => {
  /** Everything except the two optional steps is done, so both rows show. */
  const nearlyDone: Partial<SetupStatus> = {
    profile_complete: true,
    availability_set: true,
    guest_booking_ready: true,
  };

  it('offers "Not now" on the optional steps only', async () => {
    mockSetup.data = status(nearlyDone);
    await render(<SetupChecklistCard />);
    // First test booking is pinned (payments wait for a business that takes none); Stripe is listed.
    expect(within(screen.getByTestId('setup-next-step')).getByText('First test booking')).toBeTruthy();
    expect(screen.getByText('Stripe payments')).toBeTruthy();
    expect(screen.getAllByText('Not now')).toHaveLength(2);
  });

  it('does not offer "Not now" on a required step', async () => {
    mockSetup.data = status({ ...nearlyDone, guest_booking_ready: false });
    await render(<SetupChecklistCard />);
    expect(screen.getAllByText('Add your services').length).toBeGreaterThan(0);
    // Still only the two optional rows carry the action.
    expect(screen.getAllByText('Not now')).toHaveLength(2);
  });

  it('snoozes the step it belongs to, without navigating', async () => {
    mockSetup.data = status(nearlyDone);
    await render(<SetupChecklistCard />);
    await press(screen.getAllByText('Not now')[0]!);
    expect(mockSnooze.mutate).toHaveBeenCalledWith('first_booking_made');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('hides the row immediately, without waiting for the server', async () => {
    // The mutation is mocked and never resolves a refetch, so anything still on
    // screen after the press would be waiting on the network.
    mockSetup.data = status(nearlyDone);
    await render(<SetupChecklistCard />);
    await press(screen.getAllByText('Not now')[0]!);
    expect(screen.queryByText('First test booking')).toBeNull();
    expect(screen.getByText('Stripe payments')).toBeTruthy();
  });

  it('hides a step the server reports as snoozed', async () => {
    mockSetup.data = status({
      ...nearlyDone,
      setup_checklist_snoozed_keys: ['stripe_connected'],
    });
    await render(<SetupChecklistCard />);
    expect(screen.queryByText('Stripe payments')).toBeNull();
    expect(screen.getByText('First test booking')).toBeTruthy();
    expect(screen.getAllByText('Not now')).toHaveLength(1);
  });
});
