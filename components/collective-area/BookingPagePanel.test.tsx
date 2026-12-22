/**
 * Manage Collective, Booking page (UX audit CO-15): the look, names and address, and the website code
 * and QR code that used to be on the Booking page screen, for the host and for a member.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { BookingPagePanel } from '@/components/collective-area/BookingPagePanel';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/env', () => ({ getWebUrl: () => 'https://app.example.com', isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));
const mockSetStringAsync = jest.fn((..._a: unknown[]) => Promise.resolve(true));
jest.mock('expo-clipboard', () => ({ setStringAsync: (...args: unknown[]) => mockSetStringAsync(...args) }));
jest.mock('@/components/bookingPage/BookingPageQrCard', () => {
  const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native');
  return { BookingPageQrCard: ({ url }: { url: string }) => <T testID="qr-card">{url}</T> };
});
jest.mock('@/components/bookingPage/TeamProfilesSheet', () => {
  const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native');
  return { TeamProfilesSheet: ({ visible }: { visible: boolean }) => (visible ? <T>People sheet</T> : null) };
});
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));
const mockUpdateVenueAsync = jest.fn(() => Promise.resolve({}));
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useUpdateVenue: () => ({ mutateAsync: mockUpdateVenueAsync, isPending: false }),
}));
let mockCollectives: Record<string, unknown>[] = [];
jest.mock('@/lib/queries/useCollectives', () => ({
  useCollectives: () => ({ data: { collectives: mockCollectives }, isLoading: false, refetch: jest.fn() }),
}));
// The editor and the member's summary have their own tests; here, what they are handed.
const mockContent = jest.fn();
jest.mock('@/components/linked/CombinedPageScopeContent', () => ({
  CombinedPageScopeContent: (props: unknown) => {
    mockContent(props);
    return null;
  },
}));
let mockVenue: Record<string, unknown> | null;
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: mockVenue, isLoading: false }) }));

const onOpenServices = jest.fn();
function Panel({ isHost = true }: { isHost?: boolean }) {
  return (
    <>
      <Text>Manage Collective</Text>
      <BookingPagePanel
        collectiveId="col-1"
        isHost={isHost}
        hostName="Second Studio"
        onOpenServices={onOpenServices}
        onEnded={jest.fn()}
      />
    </>
  );
}

async function press(getEl: () => Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(getEl());
  });
}
async function changeText(node: Parameters<typeof fireEvent.changeText>[0], value: string) {
  await act(async () => {
    fireEvent.changeText(node, value);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCollectives = [];
  mockVenue = { id: 'v1', name: 'Plus One Salon', slug: 'plus-1', embed_accent_colour: null };
});

function liveCollective(over: Record<string, unknown> = {}) {
  return {
    id: 'col-1',
    name: 'Glow Collective',
    slug: 'glow',
    status: 'active',
    pageMode: 'unified_catalog',
    slugStrategy: 'dedicated',
    adoptedVenueId: null,
    isHost: true,
    hostVenueId: 'v1',
    myVenueId: 'v1',
    myMembershipStatus: 'active',
    activeMemberCount: 2,
    members: [
      { venueId: 'v1', venueName: 'Plus One Salon', venueSlug: 'plus-1' },
      { venueId: 'v2', venueName: 'Second Studio', venueSlug: 'second-studio' },
    ],
    ...over,
  };
}

describe('BookingPagePanel', () => {
  it('gives the shared booking page’s website code and QR code, with no choice', async () => {
    mockCollectives = [liveCollective()];
    await act(async () => {
      render(<Panel />);
    });

    expect(screen.getByText(/show the Glow Collective shared booking page/)).toBeTruthy();
    expect(screen.getByText(/<iframe src="https:\/\/app\.example\.com\/embed\/c\/glow"/)).toBeTruthy();
    expect(screen.queryByText('What to embed')).toBeNull();
    expect(screen.getByText(/Leave it empty to use the shared booking page’s own colour/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/c/glow');

    await press(() => screen.getByText('Copy code'));
    expect(mockSetStringAsync.mock.calls[0][0]).toContain('/embed/c/glow');
  });

  it('gives a member business the same embed and QR code as the host', async () => {
    mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
    await act(async () => {
      render(<Panel />);
    });

    expect(screen.getByText(/show the Glow Collective shared booking page/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/c/glow');
  });

  it('points the QR code at an adopted member address, while the embed stays the collective’s', async () => {
    mockCollectives = [liveCollective({ slugStrategy: 'adopt_member', adoptedVenueId: 'v2' })];
    await act(async () => {
      render(<Panel />);
    });

    expect(screen.getByText(/embed\/c\/glow/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/second-studio');
  });

  it('carries the business’s accent colour, one setting shared with its own widget', async () => {
    mockCollectives = [liveCollective()];
    mockVenue = { ...(mockVenue as Record<string, unknown>), embed_accent_colour: '4F46E5' };
    await act(async () => {
      render(<Panel />);
    });

    expect(screen.getByText(/embed\/c\/glow\?accent=4f46e5/)).toBeTruthy();
  });

  it('saves the accent, and the confirmation fades after 2.5 s as on the web', async () => {
    jest.useFakeTimers();
    try {
      mockCollectives = [liveCollective()];
      await act(async () => {
        render(<Panel />);
      });
      await changeText(screen.getByPlaceholderText('#003b6f'), '#d0c0b0');
      await act(async () => {
        jest.advanceTimersByTime(700);
      });
      expect(mockUpdateVenueAsync).toHaveBeenCalledWith({ embed_accent_colour: 'd0c0b0' });
      expect(screen.getByText('Accent colour saved.')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(2500);
      });
      expect(screen.queryByText('Accent colour saved.')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers no website code before clients can use the page', async () => {
    mockCollectives = [liveCollective({ activeMemberCount: 1 })];
    await render(<Panel />);
    expect(mockContent).toHaveBeenCalled();
    expect(screen.queryByTestId('qr-card')).toBeNull();
    expect(screen.queryByText('Embed on your website')).toBeNull();
  });

  it('tells a member who looks after the page, and opens its own people from there', async () => {
    mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
    await render(<Panel isHost={false} />);
    expect(screen.getByText(/^Second Studio looks after how the page looks/)).toBeTruthy();
    const props = mockContent.mock.calls.at(-1)![0] as {
      inManageCollective: boolean;
      onEditPeople: () => void;
      onOpenManageCollective: () => void;
    };
    // Already in Manage Collective: nothing points there, and its services are one press away.
    expect(props.inManageCollective).toBe(true);
    props.onOpenManageCollective();
    expect(onOpenServices).toHaveBeenCalled();
    await act(async () => props.onEditPeople());
    expect(screen.getByText('People sheet')).toBeTruthy();
  });
});
