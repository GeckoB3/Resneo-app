/**
 * The ResNeo marketplace card on Booking page (web `MarketplaceSection.tsx`): status, the switch,
 * what blocks listing with a way to fix each, up to three categories, the card preview, and the
 * read-only view staff get. jest hoists mock factories, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { MarketplaceOwnerState } from '@/lib/marketplace/owner-state';

jest.mock('expo-image', () => ({ Image: 'Image' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockOpenBrowser = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...a: unknown[]) => mockOpenBrowser(...a) }));
jest.mock('@/lib/env', () => ({ getWebUrl: () => 'https://web.example.com', isBackendConfigured: () => true }));
// The venue the app is showing: a fix on the web dashboard names it (`?site=`, web roles plan §6.2b).
const mockVenueId = '5d0c6a3e-7b1f-4a2c-9e8d-1f2a3b4c5d6e';
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { id: mockVenueId } }) }));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
// A dashboard fix opens signed in (AP-8) through the web hand-off; onboarding and /book do not.
const mockOpenWeb = jest.fn((..._a: unknown[]) => Promise.resolve('signed-in'));
jest.mock('@/lib/web/openWebDashboard', () => ({
  ...jest.requireActual('@/lib/web/openWebDashboard'),
  openWebDashboard: (...a: unknown[]) => mockOpenWeb(...a),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok-1' }));

let mockQuery: { data: MarketplaceOwnerState | undefined; isError: boolean };
const mockMutateAsync = jest.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
jest.mock('@/lib/queries/useMarketplace', () => ({
  useMarketplaceOwnerState: () => mockQuery,
  useUpdateMarketplace: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));

import { MarketplaceSection } from '@/components/bookingPage/MarketplaceSection';

const OPTIONS = [
  { value: 'hair', label: 'Hair salons', examples: 'Cutting, colouring, styling, extensions' },
  { value: 'barber', label: 'Barbers', examples: 'Cuts, fades, beard trims' },
  { value: 'nails', label: 'Nail salons', examples: 'Manicures, pedicures' },
  { value: 'beauty', label: 'Beauty salons', examples: 'Facials, waxing' },
];

function ownerState(over: Partial<MarketplaceOwnerState> = {}): MarketplaceOwnerState {
  return {
    available: true,
    listed: true,
    categories: ['hair'],
    category_source: 'owner',
    showing: true,
    reasons: [],
    card: {
      listing_key: 'venue:v1',
      kind: 'venue',
      href: '/book/plus-1',
      name: 'Plus One Salon',
      categories: ['hair'],
      primary_category: 'hair',
      town: 'Belfast',
      about: null,
      has_bio: false,
      cover_photo_url: null,
      logo_url: null,
      models: ['appointments'],
      delivery: ['venue'],
      price_from_pence: 2500,
      currency: 'GBP',
    },
    collective: null,
    category_options: OPTIONS,
    ...over,
  };
}

async function press(el: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(el);
  });
}

beforeEach(() => {
  mockQuery = { data: ownerState(), isError: false };
  mockMutateAsync.mockReset();
  mockMutateAsync.mockResolvedValue({});
  mockPush.mockClear();
  mockOpenBrowser.mockClear();
  mockOpenWeb.mockClear();
  mockToast.success.mockClear();
});

describe('MarketplaceSection', () => {
  it('hides itself until the marketplace is available, and when the read fails', async () => {
    mockQuery = { data: ownerState({ available: false }), isError: false };
    await render(<MarketplaceSection isAdmin />);
    expect(screen.queryByTestId('marketplace-section')).toBeNull();

    mockQuery = { data: undefined, isError: true };
    await render(<MarketplaceSection isAdmin />);
    expect(screen.queryByTestId('marketplace-section')).toBeNull();
  });

  it('shows the status, the categories and the card preview', async () => {
    await render(<MarketplaceSection isAdmin />);
    expect(screen.getByText('Showing on the marketplace')).toBeTruthy();
    expect(screen.getByText('Show my business on the ResNeo marketplace')).toBeTruthy();
    expect(screen.getByText('Your categories')).toBeTruthy();
    expect(screen.getByText('Main')).toBeTruthy();
    expect(screen.getByTestId('marketplace-preview')).toBeTruthy();
    expect(screen.getByText('Hair salon · Belfast')).toBeTruthy();
    expect(screen.getByText('From £25')).toBeTruthy();
  });

  describe('the card preview photos', () => {
    const withCard = (over: Partial<NonNullable<MarketplaceOwnerState['card']>>) => {
      const state = ownerState();
      mockQuery = { data: { ...state, card: { ...state.card!, ...over } }, isError: false };
    };
    const COVER = 'https://img.test/cover.jpg';
    const LOGO = 'https://img.test/logo.png';

    it('fits the whole cover inside the frame, over a blurred copy, and never crops it', async () => {
      withCard({ cover_photo_url: COVER });
      await render(<MarketplaceSection isAdmin />);
      expect(screen.getByTestId('marketplace-preview-cover-backdrop').props).toMatchObject({
        contentFit: 'cover',
        blurRadius: 24,
      });
      expect(screen.getByTestId('marketplace-preview-cover-photo').props.contentFit).toBe('contain');
    });

    it('shows only the region the owner chose', async () => {
      withCard({ cover_photo_url: COVER, cover_crop_box: { x: 0.25, y: 0.25, w: 0.5, h: 0.5, ar: 1 } });
      await render(<MarketplaceSection isAdmin />);
      expect(screen.queryByTestId('marketplace-preview-cover-photo')).toBeNull();
      expect(screen.getByTestId('marketplace-preview-cover-backdrop')).toBeTruthy();
    });

    it('uses the owner framing for the logo, and the whole image when there is none', async () => {
      withCard({ cover_photo_url: COVER, logo_url: LOGO, logo_crop: { x: 60, y: 50, zoom: 1.5 } });
      await render(<MarketplaceSection isAdmin />);
      const framed = screen.getByTestId('marketplace-preview-logo-image');
      expect(framed.props.contentFit).toBe('cover');
      // 58px inside the 3px border: 10% of that across, scaled 1.5.
      expect(framed.props.style.transform).toEqual([
        { translateX: expect.closeTo(5.8) },
        { translateY: 0 },
        { scale: 1.5 },
      ]);

      withCard({ cover_photo_url: COVER, logo_url: LOGO });
      await render(<MarketplaceSection isAdmin />);
      expect(screen.getByTestId('marketplace-preview-logo-image').props.contentFit).toBe('contain');
    });

    it('makes the logo the main image when there is no cover', async () => {
      withCard({ logo_url: LOGO });
      await render(<MarketplaceSection isAdmin />);
      expect(screen.queryByTestId('marketplace-preview-cover')).toBeNull();
      expect(screen.getByTestId('marketplace-preview-logo')).toBeTruthy();
    });

    it('shows one image once when the cover and logo are the same file', async () => {
      withCard({ cover_photo_url: COVER, logo_url: COVER });
      await render(<MarketplaceSection isAdmin />);
      expect(screen.getByTestId('marketplace-preview-cover')).toBeTruthy();
      expect(screen.queryByTestId('marketplace-preview-logo')).toBeNull();
    });
  });

  it('switches the listing off and says so', async () => {
    await render(<MarketplaceSection isAdmin />);
    await act(async () => {
      fireEvent(screen.getByLabelText('Show my business on the ResNeo marketplace'), 'valueChange', false);
    });
    expect(mockMutateAsync).toHaveBeenCalledWith({ listed: false });
    expect(mockToast.success).toHaveBeenCalledWith('Your marketplace listing is switched off.');
  });

  it('lists what stops it showing, with a way to fix each in the app', async () => {
    mockQuery = {
      data: ownerState({
        showing: false,
        reasons: [
          { code: 'opted_out', text: 'You have switched your listing off.', fix_href: null },
          { code: 'no_town', text: 'Add your town to your business address.', fix_href: '/dashboard/settings?tab=profile' },
          { code: 'onboarding_incomplete', text: 'Finish setting up your account.', fix_href: '/onboarding' },
        ],
      }),
      isError: false,
    };
    await render(<MarketplaceSection isAdmin />);
    expect(screen.getByText('Not showing yet')).toBeTruthy();
    expect(screen.getByText('To appear on the marketplace:')).toBeTruthy();
    expect(screen.queryByText(/You have switched your listing off/)).toBeNull();

    const links = screen.getAllByText('Go there');
    await press(links[0]!);
    expect(mockPush).toHaveBeenCalledWith('/manage/venue-profile');
    await press(links[1]!);
    expect(mockOpenBrowser).toHaveBeenCalledWith(`https://web.example.com/onboarding?site=${mockVenueId}`);
    expect(mockOpenWeb).not.toHaveBeenCalled();
  });

  it('opens a dashboard fix the app has no screen for on the web, signed in and naming this business', async () => {
    mockQuery = {
      data: ownerState({
        showing: false,
        reasons: [{ code: 'something_new', text: 'Check your messages settings.', fix_href: '/dashboard/settings?tab=comms' }],
      }),
      isError: false,
    };
    await render(<MarketplaceSection isAdmin />);
    await press(screen.getByText('Go there'));
    expect(mockOpenWeb).toHaveBeenCalledWith(`/dashboard/settings?tab=comms&site=${mockVenueId}`, { accessToken: 'tok-1' });
    expect(mockOpenBrowser).not.toHaveBeenCalled();
  });

  it('opens the public marketplace without naming a business', async () => {
    await render(<MarketplaceSection isAdmin />);
    await press(screen.getByText('resneo.com/book'));
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://web.example.com/book');
  });

  it('asks the owner to confirm suggested categories, or change them', async () => {
    mockQuery = { data: ownerState({ category_source: 'suggested', categories: ['hair', 'nails'] }), isError: false };
    await render(<MarketplaceSection isAdmin />);
    expect(screen.getByTestId('marketplace-suggested')).toBeTruthy();
    expect(screen.queryByText('Your categories')).toBeNull();

    await press(screen.getByText('Yes, that is right'));
    expect(mockMutateAsync).toHaveBeenCalledWith({ categories: ['hair', 'nails'] });
    expect(mockToast.success).toHaveBeenCalledWith('Your marketplace categories are confirmed.');

    await press(screen.getByText('Change'));
    expect(screen.getByText('Your categories')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
  });

  it('allows three categories, a new main one, and saves them in order', async () => {
    await render(<MarketplaceSection isAdmin />);
    await press(screen.getByLabelText('Barbers'));
    await press(screen.getByLabelText('Nail salons'));
    // A fourth is refused while three are ticked.
    expect(screen.getByLabelText('Beauty salons').props.accessibilityState).toMatchObject({ disabled: true });
    await press(screen.getByLabelText('Make Nail salons your main category'));
    await press(screen.getByText('Save categories'));
    expect(mockMutateAsync).toHaveBeenCalledWith({ categories: ['nails', 'hair', 'barber'] });
    expect(mockToast.success).toHaveBeenCalledWith('Your marketplace categories are saved.');
  });

  it('shows the server’s refusal inline', async () => {
    const { ApiError } = jest.requireActual('@/lib/api/client');
    mockMutateAsync.mockRejectedValue(new ApiError('Only an admin can change the marketplace listing.', 403));
    await render(<MarketplaceSection isAdmin />);
    await press(screen.getByText('Save categories'));
    expect(screen.getByText('Only an admin can change the marketplace listing.')).toBeTruthy();
  });

  it('is read only for staff', async () => {
    mockQuery = { data: ownerState({ category_source: 'suggested', categories: ['hair'] }), isError: false };
    await render(<MarketplaceSection isAdmin={false} />);
    expect(screen.getByLabelText('Show my business on the ResNeo marketplace').props.disabled).toBe(true);
    expect(screen.queryByText('Yes, that is right')).toBeNull();
    expect(screen.queryByText('Save categories')).toBeNull();
  });

  it('names the collective that lists the appointments', async () => {
    mockQuery = {
      data: ownerState({ collective: { public_name: 'Glow', public_path: '/book/glow', is_host: false } }),
      isError: false,
    };
    await render(<MarketplaceSection isAdmin />);
    expect(
      screen.getByText('Your appointments are listed through Glow. Its listing is managed by the host business.'),
    ).toBeTruthy();
  });
});
