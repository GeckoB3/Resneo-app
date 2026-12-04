/**
 * Reports, SMS usage (web `SmsUsageSection.tsx`, 2026-12-04): the totals, the billing period's
 * allowance, the list of texts with their wording, and the filters the tab asks the route with.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { SmsUsageMessage, SmsUsageReport } from '@/types/reports';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/reports/SvgStackedBarChart', () => ({ SvgStackedBarChart: () => null }));
jest.mock('@/components/ui/DatePickerField', () => ({ DatePickerField: () => null }));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
const mockShare = jest.fn(async (_name: string, _rows: string[][]) => ({ ok: true }));
jest.mock('@/lib/reports/csv-export', () => ({ buildAndShareCsv: (name: string, rows: string[][]) => mockShare(name, rows) }));

const mockQueries: string[] = [];
let mockReport: SmsUsageReport | undefined;
const mockExport = jest.fn(async (_query: string): Promise<SmsUsageReport> => mockReport!);
jest.mock('@/lib/queries/useSmsUsageReport', () => ({
  useSmsUsageReport: (query: string) => {
    mockQueries.push(query);
    return { data: mockReport, isLoading: false, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  useSmsUsageExport: () => mockExport,
}));

import { SmsUsageSection } from '@/components/reports/SmsUsageSection';

function message(over: Partial<SmsUsageMessage> = {}): SmsUsageMessage {
  return {
    id: 'm1',
    sent_at: '2026-12-04T14:05:00Z',
    local_date: '2026-12-04',
    local_time: '14:05',
    type_key: 'booking-confirmation',
    type_label: 'Booking confirmation',
    segments: 2,
    client_name: 'Jane Smith',
    client_erased: false,
    recipient_phone: '+447700900123',
    body: 'Hi Jane, your booking is confirmed.',
    characters: 35,
    special_characters: false,
    ...over,
  };
}

function report(over: Partial<SmsUsageReport> = {}): SmsUsageReport {
  return {
    preset: 'this_billing_period',
    from: '2026-11-07',
    to: '2026-12-07',
    today: '2026-12-04',
    billing_period: true,
    allowance: { included: 250, counted: 51, over: 0, over_pence: 0 },
    totals: { texts: 36, segments: 51, long_texts: 15, average_segments: 1.4 },
    by_type: [
      { key: 'booking-confirmation', label: 'Booking confirmation', texts: 20, segments: 30 },
      { key: 'pre-visit-reminder', label: 'Pre-visit reminder', texts: 16, segments: 21 },
    ],
    grain: 'day',
    periods: [{ period_start: '2026-12-04', period_end: '2026-12-04', texts: 2, segments: 3 }],
    messages: {
      rows: [
        message(),
        message({ id: 'm2', segments: 1, client_name: null, body: null, characters: null, special_characters: null, local_date: '2025-11-30' }),
        message({ id: 'm3', client_erased: true, client_name: null, recipient_phone: null, body: null }),
      ],
      total: 36,
      segments: 51,
      page: 1,
      page_size: 50,
      pages: 1,
      truncated: false,
    },
    ...over,
  };
}

const lastQuery = () => mockQueries[mockQueries.length - 1];

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockQueries.length = 0;
  mockReport = report();
});
afterEach(() => jest.useRealTimers());

it('shows the billing period, its allowance and the four totals', async () => {
  await render(<SmsUsageSection today="2026-12-04" />);
  expect(lastQuery()).toBe('preset=this_billing_period');
  expect(screen.getByText('SMS usage, 7 Nov to 7 Dec 2026')).toBeTruthy();
  expect(screen.getByText('51 of 250 included segments used (199 left)')).toBeTruthy();
  expect(screen.getAllByText('Texts sent').length).toBe(2);
  expect(screen.getByText('36')).toBeTruthy();
  expect(screen.getByText('1.4')).toBeTruthy();
  expect(screen.getByText('42% used 2 or more segments')).toBeTruthy();
  expect(screen.getByText('Showing 1 to 36 of 36 texts, 51 segments in all.')).toBeTruthy();
});

it('says what segments beyond the allowance cost, and leaves the allowance off other ranges', async () => {
  mockReport = report({ allowance: { included: 250, counted: 260, over: 10, over_pence: 50 } });
  const view = await render(<SmsUsageSection today="2026-12-04" />);
  expect(screen.getByText('10 segments beyond your allowance, about £0.50.')).toBeTruthy();
  mockReport = report({ billing_period: false, allowance: null, preset: 'this_week' });
  await act(async () => {
    fireEvent.press(screen.getByText('This week'));
  });
  expect(lastQuery()).toBe('preset=this_week');
  view.rerender(<SmsUsageSection today="2026-12-04" />);
  expect(screen.queryByTestId('sms-usage-allowance')).toBeNull();
});

it('lists each text with its client, number, time and type, and opens its wording', async () => {
  await render(<SmsUsageSection today="2026-12-04" />);
  expect(screen.getByText('Jane Smith')).toBeTruthy();
  expect(screen.getAllByText('+447700900123').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Fri 4 Dec, 14:05 · Booking confirmation').length).toBe(2);
  // A text from another year carries its year; one with no name shows its number.
  expect(screen.getByText('Sun 30 Nov 2025, 14:05 · Booking confirmation')).toBeTruthy();
  expect(screen.getByText('Erased client')).toBeTruthy();

  await act(async () => {
    fireEvent.press(screen.getByTestId('sms-row-m1'));
  });
  expect(screen.getByText('Hi Jane, your booking is confirmed.')).toBeTruthy();
  expect(screen.getByText('35 characters, 2 segments.')).toBeTruthy();

  await act(async () => {
    fireEvent.press(screen.getByTestId('sms-row-m2'));
  });
  expect(
    screen.getByText('The wording of this text was not kept. Texts sent before December 2026 show their type and segments only.'),
  ).toBeTruthy();

  await act(async () => {
    fireEvent.press(screen.getByTestId('sms-row-m3'));
  });
  expect(screen.getByText('Their details were erased, so the wording is no longer kept.')).toBeTruthy();
});

it('asks with the type, segments, sort and search chosen', async () => {
  await render(<SmsUsageSection today="2026-12-04" clientWord="Patient" />);
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Show only Pre-visit reminder'));
  });
  expect(lastQuery()).toBe('preset=this_billing_period&type=pre-visit-reminder');
  await act(async () => {
    fireEvent.press(screen.getByText('2 or more'));
  });
  await act(async () => {
    fireEvent.press(screen.getByText('Most segments first'));
  });
  expect(lastQuery()).toBe('preset=this_billing_period&type=pre-visit-reminder&min_segments=2&sort=most_segments');

  await act(async () => {
    fireEvent.changeText(screen.getByPlaceholderText('Patient name or number'), ' jane ');
  });
  // The search waits for a pause in typing.
  expect(lastQuery()).not.toContain('q=');
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
  expect(lastQuery()).toContain('q=jane');

  await act(async () => {
    fireEvent.press(screen.getByText('Clear filters'));
  });
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
  // As on the web, the order chosen stays.
  expect(lastQuery()).toBe('preset=this_billing_period&sort=most_segments');
});

it('pages through the list', async () => {
  mockReport = report({ messages: { ...report().messages, total: 120, pages: 3 } });
  await render(<SmsUsageSection today="2026-12-04" />);
  expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('Next'));
  });
  expect(lastQuery()).toBe('preset=this_billing_period&page=2');
});

it('exports every matching text with the web columns', async () => {
  await render(<SmsUsageSection today="2026-12-04" clientWord="Patient" />);
  await act(async () => {
    fireEvent.press(screen.getByText('Export CSV'));
  });
  expect(mockExport).toHaveBeenCalledWith('preset=this_billing_period');
  const [name, rows] = mockShare.mock.calls[0]!;
  expect(name).toBe('sms-usage-2026-11-07-2026-12-07.csv');
  expect(rows[0]).toEqual(['Date', 'Time', 'Patient', 'Number', 'Type', 'Segments', 'Characters', 'Wording']);
  expect(rows[1]).toEqual(['2026-12-04', '14:05', 'Jane Smith', '+447700900123', 'Booking confirmation', '2', '35', 'Hi Jane, your booking is confirmed.']);
  expect(rows[3]![2]).toBe('Erased client');
});

it('says when there is nothing to export', async () => {
  mockReport = report({ messages: { ...report().messages, rows: [], total: 0, segments: 0 } });
  await render(<SmsUsageSection today="2026-12-04" />);
  expect(screen.getByText('No texts were sent in this range.')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('Export CSV'));
  });
  expect(mockToast.info).toHaveBeenCalledWith('There are no texts to export for this range and these filters.');
  expect(mockExport).not.toHaveBeenCalled();
});
