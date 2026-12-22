/**
 * Leaving a half-made booking asks first (UX audit AD-1): the X, the iPhone swipe down and Android
 * Back from the first page. While the wizard has a page to go back to, Android Back goes there. Once
 * the booking is made there is nothing to lose, and Done closes the form.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/providers/AppLockProvider', () => ({ AppLockCover: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const builder: Record<string, () => unknown> = {};
  for (const m of ['activeOffsetY', 'failOffsetY', 'onChange', 'onEnd']) builder[m] = () => builder;
  return {
    Gesture: { Pan: () => builder },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: (props: object) => React.createElement(View, props),
  };
});

/** What React Navigation does with a way out: tell the screen, which may hold it. */
let mockLeaving: ((e: { preventDefault: () => void; data: { action: unknown } }) => void)[] = [];
const mockLeft = jest.fn();
const mockNavigation = {
  addListener: (_: string, fn: (typeof mockLeaving)[number]) => {
    mockLeaving.push(fn);
    return () => {
      mockLeaving = mockLeaving.filter((l) => l !== fn);
    };
  },
  dispatch: (action: unknown) => mockLeft(action),
};
function mockTryToLeave(action: string) {
  let held = false;
  for (const fn of [...mockLeaving]) fn({ preventDefault: () => (held = true), data: { action } });
  if (!held) mockLeft(action);
}
/** The server answers the create: made, or not. */
let mockAnswer: (made: boolean) => void = () => {};
const mockRouter = {
  back: () => mockTryToLeave('back'),
  replace: () => mockTryToLeave('replace'),
  setParams: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useNavigation: () => mockNavigation,
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => (() => void) | void) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
}));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: { createBookingStarted: 'x' }, track: jest.fn() }));
jest.mock('@/lib/queries/useBookingFormVenue', () => ({
  useBookingFormVenue: () => ({
    venueId: 'venue_1',
    enabledModels: ['practitioner_appointment'],
    bookingModel: 'practitioner_appointment',
    pricingTier: 'appointments',
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { name: 'Own venue', booking_model: 'practitioner_appointment' } }),
}));
jest.mock('@/providers/LinkedVenueProvider', () => ({
  useLinkedVenueContext: () => ({ ownerVenueId: null, ownerVenueName: null }),
  LinkedVenueContext: { Provider: ({ children }: { children: React.ReactNode }) => children },
}));
jest.mock('@/components/booking-wizard/ClassBookingFlow', () => ({ ClassBookingFlow: () => null }));
jest.mock('@/components/booking-wizard/EventBookingFlow', () => ({ EventBookingFlow: () => null }));
jest.mock('@/components/booking-wizard/ResourceBookingFlow', () => ({ ResourceBookingFlow: () => null }));

/** A two-page flow that reports itself as the real ones do; those reports have their own suites. */
jest.mock('@/components/booking-wizard/ServiceBookingFlow', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  const shell = require('@/components/booking-wizard/booking-form-shell');
  const Creating = () => {
    shell.useReportCreating(true);
    return <Text>Sending</Text>;
  };
  const { BookingWizardHeader } = require('@/components/booking-wizard/BookingWizardHeader');
  const Made = ({ onCreated }: { onCreated: (id: string) => void }) => {
    shell.useBookingMade(true);
    const close = shell.useCloseBookingForm();
    return (
      <View>
        <Pressable onPress={close}><Text>Done</Text></Pressable>
        <Pressable onPress={() => onCreated('bk-1')}><Text>View booking</Text></Pressable>
      </View>
    );
  };
  return {
    ServiceBookingFlow: ({ onCreated }: { onCreated: (id: string) => void }) => {
      const [page, setPage] = React.useState(0);
      const [sent, setSent] = React.useState(false);
      mockAnswer = (made: boolean) => {
        setSent(false);
        if (made) setPage(3);
      };
      shell.useReportBookingForm({ started: page > 0, back: page > 1 ? () => setPage(page - 1) : null });
      if (page === 3) return <Made onCreated={onCreated} />;
      return (
        <View>
          <BookingWizardHeader canGoBack={page > 1} onBack={() => setPage(page - 1)} />
          <Text>{`Page ${page}`}</Text>
          {sent ? <Creating /> : null}
          <Pressable onPress={() => setSent(true)}><Text>Create</Text></Pressable>
          <Pressable onPress={() => setPage(page + 1)}><Text>On</Text></Pressable>
        </View>
      );
    },
  };
});

import NewBookingScreen from '@/app/(app)/booking/new';

const press = (label: string) =>
  act(async () => {
    fireEvent.press(screen.getByText(label));
  });

let backPress: (() => boolean | null | undefined) | null = null;
/** Android: the screen's own answer first, else the stack leaves. */
const androidBack = () =>
  act(async () => {
    if (!backPress?.()) mockTryToLeave('hardware');
  });

beforeEach(async () => {
  mockLeaving = [];
  mockLeft.mockReset();
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
    backPress = () => handler({} as never);
    return { remove: () => (backPress = null) } as never;
  });
  await render(<NewBookingScreen />);
});
afterEach(() => jest.restoreAllMocks());

it('leaves without a word when nothing has been chosen', async () => {
  await act(async () => mockTryToLeave('swipe'));
  expect(mockLeft).toHaveBeenCalledWith('swipe');
});

it('asks before the X and the swipe lose a half-made booking, and keeps it when asked to', async () => {
  await press('On');
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Close'));
  });
  expect(screen.getByText('Discard this booking?')).toBeTruthy();
  expect(mockLeft).not.toHaveBeenCalled();
  await press('Keep editing');
  expect(screen.getByText('Page 1')).toBeTruthy();

  await act(async () => mockTryToLeave('swipe'));
  expect(mockLeft).not.toHaveBeenCalled();
  await press('Discard booking');
  expect(mockLeft).toHaveBeenCalledWith('swipe');
});

it('Android Back goes back a page, and asks from the first', async () => {
  await press('On');
  await press('On');
  await androidBack();
  expect(screen.getByText('Page 1')).toBeTruthy();
  expect(screen.queryByText('Discard this booking?')).toBeNull();
  await androidBack();
  expect(screen.getByText('Discard this booking?')).toBeTruthy();
  expect(mockLeft).not.toHaveBeenCalled();
});

it.each(['Done', 'View booking'])('%s leaves at once when the booking is made', async (label) => {
  await press('On');
  await press('On');
  await press('On');
  await press(label);
  expect(mockLeft).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Discard this booking?')).toBeNull();
});

it('waits for the answer once the booking is sent: no page back, and the question says so', async () => {
  await press('On');
  await press('On');
  await press('Create');
  await androidBack();
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Back'));
  });
  expect(screen.getByText('Page 2')).toBeTruthy();
  expect(mockLeft).not.toHaveBeenCalled();

  await act(async () => mockTryToLeave('swipe'));
  expect(screen.getByText('Still creating this booking')).toBeTruthy();
  expect(screen.queryByText("It hasn't been created yet.")).toBeNull();
  // Made while they are asked: the question goes, and the confirmation is there.
  await act(async () => mockAnswer(true));
  expect(screen.queryByText('Still creating this booking')).toBeNull();
  expect(screen.getByText('Done')).toBeTruthy();
});

it('lets them go back again when the booking was refused', async () => {
  await press('On');
  await press('On');
  await press('Create');
  await act(async () => mockAnswer(false));
  await androidBack();
  expect(screen.getByText('Page 1')).toBeTruthy();
});

it('Android Back on the confirmation closes the form, not back into the filled-in page', async () => {
  await press('On');
  await press('On');
  await press('On');
  await androidBack();
  expect(mockLeft).toHaveBeenCalledWith('hardware');
});
