/** "Takings today" on Today (UX audit MO-1): a figure only when there is one, and no figure for people refused it. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/components/take-amount/TakeAmountSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { TakeAmountButton: () => <Text>take-amount</Text> };
});
const mockRefetch = jest.fn();
const mockAsked: unknown[][] = [];
let mockQuery: Record<string, unknown> = {};
jest.mock('@/lib/queries/usePos', () => ({
  useTakingsReport: (...args: unknown[]) => {
    mockAsked.push(args);
    return { isError: false, isPaused: false, error: null, refetch: mockRefetch, ...mockQuery };
  },
}));

import { TakingsTodayHomeCard } from '@/components/today/TakingsTodayHomeCard';
import { ApiError } from '@/lib/api/client';

const data = { currency: 'EUR', totals: { net_pence: 12_345 } };

it('shows what was taken, in their currency, and opens the takings', async () => {
  mockQuery = { data };
  await render(<TakingsTodayHomeCard canTakeAmount={false} />);
  expect(screen.getByText('€123.45')).toBeTruthy();
  // Asked as a report, so a business without Checkout is asked too.
  expect(mockAsked[0]).toEqual(['today', { reports: true }]);
  expect(screen.queryByText('take-amount')).toBeNull();
  await act(async () => {
    fireEvent.press(screen.getByLabelText('See takings'));
  });
  expect(mockPush).toHaveBeenCalledWith('/reports?tab=takings');
});

it.each([
  ['it failed', { isError: true, error: new ApiError('Something went wrong.', 500) }],
  ['there is no connection', { isPaused: true }],
])('says so, with a way to try again, when %s', async (_name, state) => {
  mockQuery = state;
  await render(<TakingsTodayHomeCard canTakeAmount />);
  expect(screen.getByText("We couldn't load today's takings.")).toBeTruthy();
  expect(screen.queryByText(/0\.00/)).toBeNull();
  expect(screen.getByText('take-amount')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('Try again'));
  });
  expect(mockRefetch).toHaveBeenCalled();
});

it('hides the figure from someone the report refuses, and keeps the button they may use', async () => {
  mockQuery = { isError: true, error: new ApiError('No.', 403) };
  await render(<TakingsTodayHomeCard canTakeAmount />);
  expect(screen.queryByText('Takings today')).toBeNull();
  expect(screen.getByText('take-amount')).toBeTruthy();
});
