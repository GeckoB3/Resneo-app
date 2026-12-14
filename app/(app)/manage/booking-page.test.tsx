/**
 * Render + interaction test for the booking-page editor's NEW embed/QR/slug
 * surface (merged audit domains 12 + 14-embed).
 *
 * Scope: the additions this task owns — the "Embed on your website" card (iframe
 * snippet built from `getWebUrl()` + venue slug + accent, with a Copy button via
 * expo-clipboard), and that the inline slug field + QR card mount. The pure
 * snippet builder is unit-tested in `lib/embed/embedSnippet.test.ts`; the QR
 * capture/share in `components/bookingPage/BookingPageQrCard.test.tsx`.
 *
 * Heavy child sheets + the preview + QR card are stubbed so the screen renders
 * without driving image pickers / SVG. jest hoists mock factories, so closed-over
 * vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: () => undefined,
}));

// Stub the public booking origin so the snippet is deterministic.
jest.mock('@/lib/env', () => ({
  getWebUrl: () => 'https://app.example.com',
  isBackendConfigured: () => true,
}));

const mockSetStringAsync = jest.fn((..._a: unknown[]) => Promise.resolve(true));
// Copy link reports the activation event (web PL-1); the token hook reads Supabase, so stub both.
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-1' }));
const mockReportActivation = jest.fn();
jest.mock('@/lib/metrics/reportActivationEvent', () => ({
  reportActivationEvent: (...args: unknown[]) => mockReportActivation(...args),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: (...args: unknown[]) => mockSetStringAsync(...args),
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-image', () => ({ Image: () => null }));

// Stub the heavy children we don't exercise here.
jest.mock('@/components/bookingPage/BookingPagePreview', () => ({ BookingPagePreview: () => null }));
jest.mock('@/components/bookingPage/BookingPageQrCard', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { BookingPageQrCard: ({ url }: { url: string }) => React.createElement(Text, { testID: 'qr-card' }, url) };
});
jest.mock('@/components/bookingPage/CoverCropperSheet', () => ({ CoverCropperSheet: () => null }));
jest.mock('@/components/bookingPage/GalleryEditorSheet', () => ({ GalleryEditorSheet: () => null }));
jest.mock('@/components/bookingPage/LogoFramingSheet', () => ({ LogoFramingSheet: () => null }));
jest.mock('@/components/bookingPage/ServicePhotosSheet', () => ({ ServicePhotosSheet: () => null }));
jest.mock('@/components/bookingPage/TeamProfilesSheet', () => ({ TeamProfilesSheet: () => null }));
// The marketplace card has its own tests; here it only has to sit at the end of each view.
jest.mock('@/components/bookingPage/MarketplaceSection', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    MarketplaceSection: ({ isAdmin }: { isAdmin: boolean }) =>
      React.createElement(Text, { testID: 'marketplace-section' }, isAdmin ? 'admin' : 'staff'),
  };
});

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

const mockUpdateConfigAsync = jest.fn(() => Promise.resolve({}));
jest.mock('@/lib/queries/useBookingPage', () => ({
  useUpdateBookingPageConfig: () => ({ mutateAsync: mockUpdateConfigAsync, isPending: false }),
}));

const mockUpdateVenueAsync = jest.fn(() => Promise.resolve({}));
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useUpdateVenue: () => ({ mutateAsync: mockUpdateVenueAsync, isPending: false }),
}));

jest.mock('@/lib/queries/useVenueImageUpload', () => ({
  pickVenueImage: jest.fn(),
  useUploadVenueLogo: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUploadVenueCover: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

// Slug availability — report the typed slug as free so the Save button enables.
const mockSlugAvail = { data: { available: true }, isFetching: false } as {
  data: { available: boolean } | undefined;
  isFetching: boolean;
};
// The editor reads the venue's categories to decide whether to offer the
// services-layout control (R23-3); this surface has none.
jest.mock('@/lib/queries/useServicesManage', () => ({
  useManagedServices: () => ({ data: { services: [], categories: [] } }),
}));
jest.mock('@/lib/queries/useSlugAvailable', () => ({
  useSlugAvailable: () => mockSlugAvail,
}));
// The combined-page notice (R24-3) reads the venue's collectives. Most tests use a
// venue that books for itself (an empty list); the collective tests set one.
let mockCollectives: Record<string, unknown>[] = [];
let mockOwnPage: Record<string, unknown> | null = null;
jest.mock('@/lib/queries/useCollectives', () => ({
  useCollectives: () => ({ data: { collectives: mockCollectives, own_page: mockOwnPage }, isLoading: false, refetch: jest.fn() }),
}));
// The combined scope's manager is exercised in its own tests.
jest.mock('@/components/linked/CombinedPageScopeContent', () => ({
  CombinedPageScopeContent: () => null,
}));

let mockVenue: Record<string, unknown> | null;
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, isLoading: false }),
}));

import BookingPageScreen from '@/app/(app)/manage/booking-page';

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
  mockCollectives = [];
  mockOwnPage = null;
  mockSetStringAsync.mockClear();
  mockUpdateVenueAsync.mockClear();
  mockUpdateConfigAsync.mockClear();
  mockToast.success.mockClear();
  mockToast.error.mockClear();
  mockSlugAvail.data = { available: true };
  mockSlugAvail.isFetching = false;
  mockVenue = {
    id: 'v1',
    name: 'Plus One Salon',
    slug: 'plus-1',
    current_user_role: 'admin',
    embed_accent_colour: null,
    booking_page_config: {},
  };
});

describe('Booking page — embed / QR / slug surface', () => {
  it('renders the embed snippet built from the web origin + business slug, and the QR card', async () => {
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText('Embed on your website')).toBeTruthy();
    // The iframe snippet is shown verbatim (built from getWebUrl + slug).
    expect(
      screen.getByText(/<iframe src="https:\/\/app\.example\.com\/embed\/plus-1"/),
    ).toBeTruthy();
    expect(screen.getByText(/embed\/resize\.js/)).toBeTruthy();
    // QR card mounted with the public booking URL.
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/plus-1');
  });

  it('copies the embed snippet to the clipboard on "Copy code"', async () => {
    await act(async () => {
      render(<BookingPageScreen />);
    });

    await press(() => screen.getByText('Copy code'));

    expect(mockSetStringAsync).toHaveBeenCalledTimes(1);
    const copied = mockSetStringAsync.mock.calls[0][0] as string;
    expect(copied).toContain('<iframe src="https://app.example.com/embed/plus-1"');
    expect(copied).toContain('id="reserveni-widget"');
    expect(mockToast.success).toHaveBeenCalledWith('Embed code copied.');
  });

  it('PATCHes the slug via useUpdateVenue when a free address is saved', async () => {
    await act(async () => {
      render(<BookingPageScreen />);
    });

    // Type a new, available slug → the Save button appears and is enabled.
    await changeText(screen.getByDisplayValue('plus-1'), 'plus-one');
    await press(() => screen.getByText('Save web address'));

    expect(mockUpdateVenueAsync).toHaveBeenCalledWith({ slug: 'plus-one' });
  });
});

/** A live collective with plus-1 as its host, at the dedicated combined address. */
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

describe('Booking page: the combined page’s embed and QR code (web 4a05756e)', () => {
  it('opens on the combined page with its own embed code and QR code, and no choice', async () => {
    mockCollectives = [liveCollective()];
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText(/show the Glow Collective combined booking page/)).toBeTruthy();
    expect(screen.getByText(/<iframe src="https:\/\/app\.example\.com\/embed\/c\/glow"/)).toBeTruthy();
    expect(screen.queryByText('What to embed')).toBeNull();
    expect(screen.getByText(/Leave it empty to use the combined page’s own colour/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/c/glow');

    await press(() => screen.getByText('Copy code'));
    expect(mockSetStringAsync.mock.calls[0][0]).toContain('/embed/c/glow');
  });

  it('gives a member business the same embed and QR code as the host', async () => {
    mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText(/show the Glow Collective combined booking page/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/c/glow');
  });

  it('points the QR code at an adopted member address, while the embed stays the collective’s', async () => {
    mockCollectives = [liveCollective({ slugStrategy: 'adopt_member', adoptedVenueId: 'v2' })];
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText(/embed\/c\/glow/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/second-studio');
  });

  it('carries the business’s accent colour, one setting shared with its own widget', async () => {
    mockCollectives = [liveCollective()];
    mockVenue = { ...(mockVenue as Record<string, unknown>), embed_accent_colour: '4F46E5' };
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText(/embed\/c\/glow\?accent=4f46e5/)).toBeTruthy();
  });

  it('offers the own page’s "What to embed" choice, and the QR code follows it', async () => {
    mockCollectives = [liveCollective()];
    await act(async () => {
      render(<BookingPageScreen />);
    });
    await press(() => screen.getByText('This business’s own page'));

    expect(screen.getByText('What to embed')).toBeTruthy();
    expect(screen.getByText('This embeds only your own business’s booking flow.')).toBeTruthy();
    expect(screen.getByText(/<iframe src="https:\/\/app\.example\.com\/embed\/plus-1"/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/plus-1');

    await press(() => screen.getByLabelText('Business collective: Glow Collective'));
    expect(screen.getByText('This embeds the combined collective booking page.')).toBeTruthy();
    expect(screen.getByText(/<iframe src="https:\/\/app\.example\.com\/embed\/c\/glow"/)).toBeTruthy();
    expect(screen.getByTestId('qr-card').props.children).toBe('https://app.example.com/book/c/glow');

    await press(() => screen.getByLabelText('My business only (Plus One Salon)'));
    expect(screen.getByText(/embed\/plus-1"/)).toBeTruthy();
  });

  it('saves the accent, and the confirmation fades after 2.5 s as on the web', async () => {
    jest.useFakeTimers();
    try {
      mockCollectives = [liveCollective()];
      await act(async () => {
        render(<BookingPageScreen />);
      });
      // The combined scope has one colour field: the accent.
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

  it('shows no embed for a combined page that is not live yet', async () => {
    // One active member: the screen books for itself, and no collective is offered.
    mockCollectives = [liveCollective({ activeMemberCount: 1 })];
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.queryByText('What to embed')).toBeNull();
    expect(screen.getByText(/embed\/plus-1"/)).toBeTruthy();
  });
});

describe('Booking page: the ResNeo marketplace card (web MarketplaceSection)', () => {
  it('closes the business’s own page, editable for an admin', async () => {
    await act(async () => {
      render(<BookingPageScreen />);
    });
    expect(screen.getByTestId('marketplace-section').props.children).toBe('admin');
  });

  it('closes the combined scope too', async () => {
    mockCollectives = [liveCollective()];
    await act(async () => {
      render(<BookingPageScreen />);
    });
    expect(screen.getByTestId('marketplace-section').props.children).toBe('admin');
  });

  it('shows staff the card read only under the admins-only notice', async () => {
    mockVenue = { ...mockVenue, current_user_role: 'staff' };
    await act(async () => {
      render(<BookingPageScreen />);
    });
    expect(screen.getByText('Admins only')).toBeTruthy();
    expect(screen.getByTestId('marketplace-section').props.children).toBe('staff');
  });
});

describe('Booking page: Share link (web FR-7)', () => {
  it('opens the share sheet with the booking link and reports booking_link_shared', async () => {
     
    const { Share } = require('react-native') as typeof import('react-native');
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
    mockReportActivation.mockClear();
    await act(async () => {
      render(<BookingPageScreen />);
    });

    await press(() => screen.getByText('Share link'));

    expect(shareSpy).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://app.example.com/book/plus-1' }),
      expect.anything(),
    );
    expect(mockReportActivation).toHaveBeenCalledWith('token-1', 'booking_link_shared');
    shareSpy.mockRestore();
  });
});

/** Every link hands over and nothing else stays on the own page (web `ownPageIsResting`). */
const RESTING_OWN_PAGE = {
  collective_id: 'col-1',
  status: 'handing_over',
  reason: null,
  still_shows: null,
  own_path: '/book/plus-1',
  resting: true,
};

describe('Booking page: a resting own page shows only the combined page (owner, 14 Dec 2026)', () => {
  it('offers no own page, and keeps a member’s emails and people under "Still yours to set"', async () => {
    mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
    mockOwnPage = RESTING_OWN_PAGE;
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.queryByText('This business’s own page')).toBeNull();
    expect(screen.queryByText('Open your own page settings')).toBeNull();
    expect(screen.getByText('Still yours to set')).toBeTruthy();
    expect(screen.getByTestId('still-yours-emails')).toBeTruthy();
    expect(screen.getByText('Use my brand colour in customer emails')).toBeTruthy();
    expect(screen.getByTestId('still-yours-people')).toBeTruthy();
    // The own page's design controls are not offered.
    expect(screen.queryByText('Font style')).toBeNull();
    expect(screen.queryByText('Public page tabs')).toBeNull();
  });

  it('saves the email colour from the combined page', async () => {
    jest.useFakeTimers();
    try {
      mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
      mockOwnPage = RESTING_OWN_PAGE;
      await act(async () => {
        render(<BookingPageScreen />);
      });
      await changeText(screen.getByLabelText('Brand colour'), '#7c3aed');
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(mockUpdateConfigAsync).toHaveBeenCalledWith(expect.objectContaining({ brand_primary: '#7c3aed' }));
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives the host its emails but not a people card (its people are on the collective page it edits)', async () => {
    mockCollectives = [liveCollective()];
    mockOwnPage = RESTING_OWN_PAGE;
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByTestId('still-yours-emails')).toBeTruthy();
    expect(screen.queryByTestId('still-yours-people')).toBeNull();
    expect(screen.queryByText('This business’s own page')).toBeNull();
  });

  it('keeps the switch while the own page still shows something', async () => {
    mockCollectives = [liveCollective()];
    mockOwnPage = { ...RESTING_OWN_PAGE, status: 'partial', still_shows: 'classes', resting: false };
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.getByText('This business’s own page')).toBeTruthy();
    expect(screen.queryByText('Still yours to set')).toBeNull();
  });

  it('offers no own page while a shop or voucher page is open either, and keeps their look under "Still yours to set"', async () => {
    mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
    mockOwnPage = { ...RESTING_OWN_PAGE, resting: false };
    await act(async () => {
      render(<BookingPageScreen />);
    });

    expect(screen.queryByText('This business’s own page')).toBeNull();
    expect(screen.getByText('Your shop, vouchers and emails')).toBeTruthy();
    expect(screen.getByText('Cover photo')).toBeTruthy();
    expect(screen.getByText('Font style')).toBeTruthy();
    expect(screen.queryByText('Public page tabs')).toBeNull();
  });

  it('follows a contact choice saved on the combined page, so the next autosave does not undo it', async () => {
    jest.useFakeTimers();
    try {
      mockCollectives = [liveCollective({ isHost: false, hostVenueId: 'v2' })];
      mockOwnPage = RESTING_OWN_PAGE;
      const view = await act(async () => render(<BookingPageScreen />));
      // MemberContactDetails saved a new choice; the venue refetch brings it back.
      mockVenue = {
        ...(mockVenue as Record<string, unknown>),
        booking_page_config: { contact_display: { top: { email: true } } },
      };
      await act(async () => {
        view.rerender(<BookingPageScreen />);
      });
      await changeText(screen.getByLabelText('Brand colour'), '#7c3aed');
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      const sent = (mockUpdateConfigAsync.mock.calls as unknown as Array<[Record<string, unknown>]>).at(-1)![0];
      expect(sent.brand_primary).toBe('#7c3aed');
      expect((sent.contact_display as Record<string, { email?: boolean }> | undefined)?.top?.email).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
