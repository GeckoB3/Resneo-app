/**
 * Message the clients of ticked bookings (web bulk message, 16 Dec 2026): email only to begin
 * with, one message per booking; with SMS chosen and texts past the included segments, the cost
 * and a question first, with "Send by email only" as the way out.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));
const mockApiFetch = jest.fn(async () => ({}));
jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), apiFetch: (...a: unknown[]) => mockApiFetch(...(a as [])) }));
let mockQuote: Record<string, unknown> | null = null;
jest.mock('@/lib/queries/useBulkSmsQuote', () => ({
  QUOTE_ROUTE_MISSING: 'route-missing',
  useBulkSmsQuote: () => ({ quote: null, accessToken: 'token' }),
  fetchBulkSmsQuote: async () => mockQuote,
}));
jest.mock('@/lib/haptics', () => ({ hapticSelect: jest.fn(), hapticSuccess: jest.fn(), hapticTap: jest.fn(), hapticWarning: jest.fn() }));

import { BulkBookingMessageSheet } from '@/components/bookings/BulkBookingMessageSheet';
import type { BookingListRow } from '@/types/booking-list';

const BOOKINGS = [{ id: 'b1' }, { id: 'b2' }] as BookingListRow[];

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}
async function type(text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByTestId('bulk-booking-msg-body'), text);
  });
}
const channels = () => mockApiFetch.mock.calls.map((c) => JSON.parse((c as unknown as [string, { body: string }])[1].body).channel);

beforeEach(() => {
  mockApiFetch.mockClear();
  mockQuote = null;
});

describe('BulkBookingMessageSheet', () => {
  it('sends one message per booking, by email only to begin with', async () => {
    const onClose = jest.fn();
    await render(<BulkBookingMessageSheet bookings={BOOKINGS} onClose={onClose} />);
    await type('Running late');
    await press('Send message');
    expect(channels()).toEqual(['email', 'email']);
    expect(mockToast.success).toHaveBeenCalledWith('Message sent to 2 clients.');
    expect(onClose).toHaveBeenCalled();
  });

  it('asks before texts that go past the included segments, and can send by email instead', async () => {
    mockQuote = { texts: 2, segments_each: 1, total_segments: 2, included_remaining: 0, over_allowance_segments: 2, unit_pence: 6, cost_pence: 12, cost_label: '£0.12', free_access: false };
    await render(<BulkBookingMessageSheet bookings={BOOKINGS} onClose={jest.fn()} />);
    await press('SMS only');
    await type('Running late');
    await press('Send message');
    expect(screen.getByTestId('bulk-message-cost-check')).toBeTruthy();
    expect(screen.getByText('Send and pay about £0.12')).toBeTruthy();
    expect(mockApiFetch).not.toHaveBeenCalled();
    await press('Send and pay about £0.12');
    expect(channels()).toEqual(['sms', 'sms']);
  });
});
