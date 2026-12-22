/**
 * "What you took" (UX audit MO-1), the Takings tab for a business that has never used Checkout:
 * the total, how it was paid, each day so far, its CSV, and never a figure it does not have.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/reports/SvgBarChart', () => ({ SvgBarChart: () => null }));
// The range sheet draws its children while open, as a plain view.
jest.mock('@/components/ui/Sheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
      visible ? React.createElement(View, { testID: 'range-sheet' }, children) : null,
  };
});
// Each date field, pressed, picks the date the test set for its label.
const mockDates: Record<string, string> = {};
jest.mock('@/components/ui/DatePickerField', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    DatePickerField: (props: { accessibilityLabel: string; onChange: (v: string) => void }) =>
      React.createElement(Pressable, {
        accessibilityLabel: props.accessibilityLabel,
        onPress: () => props.onChange(mockDates[props.accessibilityLabel] ?? ''),
      }),
  };
});
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ terminology: { client: 'Client', booking: 'Appointment', staff: 'Stylist' } }),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok' }));
const mockDownload = jest.fn(async (_args: { path: string }) => ({ ok: true as const, filename: 'x.csv' }));
jest.mock('@/lib/reports/pos-report-download', () => ({
  downloadReportFile: (args: { path: string }) => mockDownload(args),
}));

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockPush = jest.fn();
jest.mock('@/components/take-amount/TakeAmountSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { TakeAmountButton: () => <Text>take-amount</Text> };
});
const mockRefetch = jest.fn();
let mockQuery: Record<string, unknown> = {};
const mockArgs: unknown[][] = [];
jest.mock('@/lib/queries/usePosReports', () => ({
  ...jest.requireActual<typeof import('@/lib/queries/usePosReports')>('@/lib/queries/usePosReports'),
  useSimpleTakings: (...args: unknown[]) => {
    mockArgs.push(args);
    return { isLoading: false, isFetching: false, isError: false, isPaused: false, error: null, refetch: mockRefetch, ...mockQuery };
  },
}));

import { SimpleTakingsSection } from '@/components/reports/pos/SimpleTakingsSection';
import type { PosReportAccess } from '@/types/pos';

const figures = { cash_pence: 4500, card_pence: 2000, online_pence: 1500, other_pence: 1000, total_pence: 9000, refunds_pence: -500, tips_pence: 300 };
const day = (d: string, over = {}) => ({ period_start: d, period_end: d, ...figures, ...over });
function takings(over = {}) {
  return {
    from: '2026-12-21',
    to: '2026-12-27',
    grain: 'day',
    today: '2026-12-22',
    currency: 'GBP',
    can_export: true,
    simple: { totals: figures, by_period: [day('2026-12-21'), day('2026-12-22', { cash_pence: 100 }), day('2026-12-23', { cash_pence: 777 })] },
    ...over,
  };
}
const access = (over: Partial<PosReportAccess> = {}): PosReportAccess =>
  ({ visible: false, can_view: false, can_export: false, can_view_takings: true, can_export_takings: true, simple_takings: true, ...over }) as PosReportAccess;
const show = (over: Partial<PosReportAccess> = {}) => render(<SimpleTakingsSection access={access(over)} today="2026-12-22" />);

beforeEach(() => {
  jest.clearAllMocks();
  mockArgs.length = 0;
  mockQuery = { data: takings() };
});

it('shows the total, how it was paid, and each day so far', async () => {
  await show();
  expect(mockArgs[0]).toEqual([{ kind: 'preset', preset: 'this-week' }, 'day']);
  expect(screen.getAllByText('£90.00').length).toBeGreaterThan(0);
  expect(screen.getByText('After £5.00 in refunds. Tips of £3.00 are on top.')).toBeTruthy();
  expect(screen.getByText('Cash you recorded')).toBeTruthy();
  expect(screen.getByText('Your own card machine, bank transfer and anything else you recorded')).toBeTruthy();
  expect(screen.getByText('£1.00')).toBeTruthy();
  // The 23rd has not happened yet.
  expect(screen.queryByText('£7.77')).toBeNull();
});

it('says when part of the past is worked out rather than recorded', async () => {
  mockQuery = { data: takings({ estimated: { note: 'Some older payments are estimated.' } }) };
  await show();
  expect(screen.getByText('Some older payments are estimated.')).toBeTruthy();
});

it('saves the CSV of this card only, for people who may', async () => {
  await show();
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Export What you took as CSV'));
  });
  const { path } = mockDownload.mock.calls[0]![0];
  expect(path).toContain('format=csv&card=simple');
  expect(path).toContain('this-week');
  mockDownload.mockClear();
});

it('offers no CSV to people who may not have one', async () => {
  await show({ can_export_takings: false });
  expect(screen.queryByLabelText('Export What you took as CSV')).toBeNull();
});

it('offers the amounts taken, and "Take an amount", on the server\'s word', async () => {
  await show();
  expect(screen.queryByText('take-amount')).toBeNull();
  expect(screen.queryByText('See the amounts you took, or refund one')).toBeNull();
  await screen.unmount();
  await show({ can_take_amount: true, has_amount_sales: true });
  expect(screen.getByText('take-amount')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('See the amounts you took, or refund one'));
  });
  expect(mockPush).toHaveBeenCalledWith('/checkout/all-sales');
});

it.each([
  ['it failed', { isError: true, error: new Error('x') }],
  ['there is no connection', { isPaused: true }],
])('says it could not load, with a way to try again, when %s', async (_name, state) => {
  mockQuery = { data: undefined, ...state };
  await show();
  expect(screen.queryByText('What you took')).toBeNull();
  await act(async () => {
    fireEvent.press(screen.getByText('Try again'));
  });
  expect(mockRefetch).toHaveBeenCalled();
});
