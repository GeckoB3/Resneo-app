/**
 * The iPad split view (AP-12, UX plan Phase 6): phones unchanged, a wide tablet shows list and
 * detail side by side, choosing updates the detail, and a booking or client link lands in the
 * split with the item chosen.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), setParams: jest.fn(), dismissTo: jest.fn() };
let mockParams: Record<string, string | undefined> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/components/bookings/detail/BookingDetailPane', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    BookingDetailPane: ({ bookingId, linked }: { bookingId: string; linked?: unknown }) => (
      <RNText>{`Booking detail ${bookingId}${linked ? ' (linked)' : ''}`}</RNText>
    ),
  };
});
jest.mock('@/components/clients/ClientDetailView', () => {
  const { Text: RNText } = jest.requireActual('react-native');
  return {
    ClientDetailView: ({ guestId, embedded }: { guestId: string; embedded?: boolean }) => (
      <RNText>{`Client detail ${guestId}${embedded ? ' (embedded)' : ''}`}</RNText>
    ),
  };
});

import BookingDetailScreen from '@/app/(app)/booking/[id]';
import ClientDetailScreen from '@/app/(app)/client/[id]';
import { BOOKING_SPLIT_EMPTY_TEXT, BookingsSplitView } from '@/components/bookings/detail/BookingsSplitView';
import { ClientsSplitView, useClientsSplit } from '@/components/clients/ClientsSplitView';
import { ListDetailSplit } from '@/components/layout/ListDetailSplit';

const PHONE = { width: 390, height: 844 };
const IPAD_LANDSCAPE = { width: 1180, height: 820 };
const IPAD_PORTRAIT = { width: 820, height: 1180 };
const BOOKING = '11111111-1111-4111-8111-111111111111';
const CLIENT = '22222222-2222-4222-8222-222222222222';

function setWindow(size: { width: number; height: number }) {
  mockWindow.width = size.width;
  mockWindow.height = size.height;
}

beforeEach(() => {
  setWindow(PHONE);
  mockParams = {};
  jest.clearAllMocks();
});

describe('ListDetailSplit', () => {
  it('on a phone renders the list alone, exactly as before', async () => {
    await render(
      <ListDetailSplit split={false} detail={<Text>Detail</Text>} emptyDetailText="Pick one">
        <Text>List</Text>
      </ListDetailSplit>,
    );
    expect(screen.getByText('List')).toBeTruthy();
    expect(screen.queryByText('Detail')).toBeNull();
    expect(screen.queryByTestId('split-view')).toBeNull();
  });

  it('on a wide tablet renders the list and the detail side by side, list first', async () => {
    await render(
      <ListDetailSplit split detail={<Text>Detail</Text>} emptyDetailText="Pick one">
        <Text>List</Text>
      </ListDetailSplit>,
    );
    const row = screen.getByTestId('split-view');
    expect(row.children.map((c) => (c as { props: { testID?: string } }).props.testID)).toEqual([
      'split-list',
      'split-detail',
    ]);
    expect(screen.getByText('List')).toBeTruthy();
    expect(screen.getByText('Detail')).toBeTruthy();
  });

  it('says what to do while nothing is chosen', async () => {
    await render(
      <ListDetailSplit split detail={null} emptyDetailText="Pick one">
        <Text>List</Text>
      </ListDetailSplit>,
    );
    expect(screen.getByText('Pick one')).toBeTruthy();
  });
});

describe('Appointments split', () => {
  function Harness({ split, initial }: { split: boolean; initial: string | null }) {
    const [id, setId] = require('react').useState(initial) as [string | null, (v: string | null) => void];
    return (
      <BookingsSplitView split={split} bookingId={id} onClear={() => setId(null)}>
        <Pressable accessibilityRole="button" onPress={() => setId('b-2')}>
          <Text>Row b-2</Text>
        </Pressable>
      </BookingsSplitView>
    );
  }

  it('shows the empty prompt, then the chosen booking, and follows a new choice', async () => {
    await render(<Harness split initial={null} />);
    expect(screen.getByText(BOOKING_SPLIT_EMPTY_TEXT)).toBeTruthy();
    await fireEvent.press(screen.getByText('Row b-2'));
    expect(screen.getByText('Booking detail b-2')).toBeTruthy();
  });

  it('on a phone shows no detail pane (the tab opens its bottom sheet as before)', async () => {
    await render(<Harness split={false} initial="b-1" />);
    expect(screen.queryByText('Booking detail b-1')).toBeNull();
  });
});

describe('Clients split', () => {
  it('a phone pushes the client page, as before', async () => {
    const { result } = await renderHook(() => useClientsSplit());
    await act(async () => result.current.openGuest(CLIENT));
    expect(mockRouter.push).toHaveBeenCalledWith(`/client/${CLIENT}`);
    expect(result.current.selectedId).toBeNull();
  });

  it('a wide tablet chooses the client instead, and shows it beside the list', async () => {
    setWindow(IPAD_LANDSCAPE);
    const { result } = await renderHook(() => useClientsSplit());
    await act(async () => result.current.openGuest(CLIENT));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(result.current.selectedId).toBe(CLIENT);

    await render(
      <ClientsSplitView split guestId={CLIENT} onSelect={jest.fn()} onClear={jest.fn()}>
        <Text>Clients list</Text>
      </ClientsSplitView>,
    );
    expect(screen.getByText('Clients list')).toBeTruthy();
    expect(screen.getByText(`Client detail ${CLIENT} (embedded)`)).toBeTruthy();
  });

  it('?openClient chooses that client once and strips the param', async () => {
    setWindow(IPAD_LANDSCAPE);
    mockParams = { openClient: CLIENT };
    const { result } = await renderHook(() => useClientsSplit());
    expect(result.current.selectedId).toBe(CLIENT);
    expect(mockRouter.setParams).toHaveBeenCalledWith({ openClient: undefined });
  });

  it('rotating to portrait keeps the chosen client by opening its page', async () => {
    setWindow(IPAD_LANDSCAPE);
    const { result, rerender } = await renderHook(() => useClientsSplit());
    await act(async () => result.current.openGuest(CLIENT));
    setWindow(IPAD_PORTRAIT);
    await rerender({});
    expect(mockRouter.push).toHaveBeenCalledWith(`/client/${CLIENT}`);
  });
});

describe('deep links on a wide tablet', () => {
  it('a booking link opens in the Appointments split, with the booking chosen', async () => {
    setWindow(IPAD_LANDSCAPE);
    mockParams = { id: BOOKING };
    await render(<BookingDetailScreen />);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/bookings', params: { openBooking: BOOKING } });
  });

  it('on a phone a booking link is the full page, as before', async () => {
    mockParams = { id: BOOKING };
    await render(<BookingDetailScreen />);
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(screen.getByText(`Booking detail ${BOOKING}`)).toBeTruthy();
  });

  it("a linked business's booking keeps its own page (its grant rides in the params)", async () => {
    setWindow(IPAD_LANDSCAPE);
    mockParams = { id: BOOKING, linkedAct: 'none', linkedVenueId: 'v2' };
    await render(<BookingDetailScreen />);
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(screen.getByText(`Booking detail ${BOOKING} (linked)`)).toBeTruthy();
  });

  it('a client link opens in the Clients split, with the client chosen', async () => {
    setWindow(IPAD_LANDSCAPE);
    mockParams = { id: CLIENT };
    await render(<ClientDetailScreen />);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/clients', params: { openClient: CLIENT } });
  });

  it('on a phone a client link is the full page, as before', async () => {
    mockParams = { id: CLIENT };
    await render(<ClientDetailScreen />);
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(screen.getByText(`Client detail ${CLIENT}`)).toBeTruthy();
  });
});
