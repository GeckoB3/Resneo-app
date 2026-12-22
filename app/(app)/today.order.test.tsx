/** AD-12 (UX audit): the day's bookings come straight after anything urgent, not at the bottom. */
import { render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));

/** Each card says its own name, so the order on screen can be read off. */
function mockCard(name: string) {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { [name]: () => <Text testID="card">{name}</Text> };
}
jest.mock('@/components/ui/PlatformAnnouncementBanners', () => ({ PlatformAnnouncementBanners: () => null }));
jest.mock('@/components/ui/Skeletons', () => ({ DetailSkeleton: () => null }));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/today/GreetingHeader', () => mockCard('GreetingHeader'));
jest.mock('@/components/pos/CollectRequests', () => mockCard('CollectRequestsCard'));
jest.mock('@/components/today/FeesToChargeHomeCard', () => mockCard('FeesToChargeHomeCard'));
jest.mock('@/components/today/ClientErasureRequestsHomeCard', () => mockCard('ClientErasureRequestsHomeCard'));
jest.mock('@/components/today/ChargesOffWarningHomeCard', () => mockCard('ChargesOffWarningHomeCard'));
jest.mock('@/components/today/WaitingForCardHomeCard', () => mockCard('WaitingForCardHomeCard'));
jest.mock('@/components/today/DepositsWaitingHomeCard', () => mockCard('DepositsWaitingHomeCard'));
jest.mock('@/components/today/SetupCards', () => mockCard('SetupCards'));
jest.mock('@/components/today/DiarySection', () => mockCard('DiarySection'));
jest.mock('@/components/today/AlertsCard', () => mockCard('AlertsCard'));
jest.mock('@/components/today/CheckoutOfferCard', () => mockCard('CheckoutOfferCard'));
jest.mock('@/components/pos/setup/SetupCard', () => mockCard('PosSetupCard'));
jest.mock('@/components/today/TakingsTodayHomeCard', () => mockCard('TakingsTodayHomeCard'));
jest.mock('@/components/take-amount/TakeAmountSheet', () => mockCard('TakeAmountButton'));
jest.mock('@/components/today/TillHomeCard', () => mockCard('TillHomeCard'));
jest.mock('@/components/today/LowStockHomeCard', () => mockCard('LowStockHomeCard'));
jest.mock('@/components/today/KpiGrid', () => mockCard('KpiGrid'));
jest.mock('@/components/reports/NewBookingsCard', () => mockCard('NewBookingsCard'));
jest.mock('@/components/today/ForecastChart', () => mockCard('ForecastChart'));
jest.mock('@/components/today/HeatmapWeek', () => mockCard('HeatmapWeek'));
jest.mock('@/components/today/CapacityCard', () => mockCard('CapacityCard'));
jest.mock('@/components/today/BookingTypeChips', () => mockCard('BookingTypeChips'));

let mockRecent: unknown[] = [];
let mockMoney: { show_takings_today?: boolean; can_take_amount?: boolean } = {};
jest.mock('@/lib/queries/useDashboardHome', () => ({
  useDashboardHome: () => ({
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
    data: {
      pricing_tier: 'appointments',
      booking_model: 'unified_scheduling',
      today: { bookings: mockRecent.length },
      forecast: [{ date: '2026-12-21' }],
      alerts: [],
      recent_bookings: mockRecent,
      ...mockMoney,
    },
  }),
}));
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ data: { staff: { role: 'admin' } } }) }));
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { timezone: 'Europe/London' } }) }));

import TodayScreen from '@/app/(app)/today';

const order = () => screen.getAllByTestId('card').map((n) => String(n.props.children));

const URGENT = [
  'CollectRequestsCard',
  'FeesToChargeHomeCard',
  'ClientErasureRequestsHomeCard',
  'ChargesOffWarningHomeCard',
  'WaitingForCardHomeCard',
  'DepositsWaitingHomeCard',
];

it('puts the day straight after the urgent cards, before set-up, offers and figures', async () => {
  mockRecent = [{ id: 'b1' }];
  await render(<TodayScreen />);
  const cards = order();
  expect(cards.slice(1, 1 + URGENT.length)).toEqual(URGENT);
  expect(cards[1 + URGENT.length]).toBe('DiarySection');
  for (const later of ['SetupCards', 'CheckoutOfferCard', 'KpiGrid', 'NewBookingsCard', 'ForecastChart']) {
    expect(cards.indexOf(later)).toBeGreaterThan(cards.indexOf('DiarySection'));
  }
});

it('shows set-up before an empty day, once', async () => {
  mockRecent = [];
  await render(<TodayScreen />);
  const cards = order();
  expect(cards.filter((c) => c === 'SetupCards')).toHaveLength(1);
  expect(cards.indexOf('SetupCards')).toBe(cards.indexOf('DiarySection') - 1);
});

describe("today's money (UX audit MO-1, MO-2)", () => {
  afterEach(() => {
    mockMoney = {};
  });
  const money = () => order().filter((c) => c === 'TakingsTodayHomeCard' || c === 'TakeAmountButton');

  it.each([
    ['nothing from an older server', {}, []],
    ['the takings, for people who may see them', { show_takings_today: true, can_take_amount: true }, ['TakingsTodayHomeCard']],
    ['only the button, for people who may just take money', { show_takings_today: false, can_take_amount: true }, ['TakeAmountButton']],
    ['nothing for people who may do neither', { show_takings_today: false, can_take_amount: false }, []],
  ])('shows %s', async (_name, fields, shown) => {
    mockMoney = fields;
    await render(<TodayScreen />);
    expect(money()).toEqual(shown);
  });
});
