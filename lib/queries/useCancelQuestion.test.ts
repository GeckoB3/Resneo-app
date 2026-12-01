/**
 * POST /api/venue/bookings/cancel-question from the app (web R1125-F4): the payload, the answer,
 * and null on a failed call so the caller falls back to the detail's `cancel_asks_who`.
 */
const mockApiFetch = jest.fn();
jest.mock('@/lib/api/client', () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'tok' }));

import { fetchCancelAsksWho } from '@/lib/queries/useCancelQuestion';

beforeEach(() => mockApiFetch.mockReset());

describe('fetchCancelAsksWho', () => {
  it('posts the booking ids with the Bearer token, and asks with the server words when the answer lists one', async () => {
    mockApiFetch.mockResolvedValue({ ask_booking_ids: ['b2'], message: 'Deposit words.' });
    await expect(fetchCancelAsksWho('tok', ['b1', 'b2', 'b1'])).resolves.toEqual({ asks: true, message: 'Deposit words.' });
    expect(mockApiFetch).toHaveBeenCalledWith('/api/venue/bookings/cancel-question', {
      accessToken: 'tok',
      method: 'POST',
      body: JSON.stringify({ booking_ids: ['b1', 'b2'] }),
    });
  });

  it('is false when the answer lists none', async () => {
    mockApiFetch.mockResolvedValue({ ask_booking_ids: [], message: null });
    await expect(fetchCancelAsksWho('tok', ['b1'])).resolves.toEqual({ asks: false, message: null });
    // An older server sends no words: ask with none, and the screen uses its own.
    mockApiFetch.mockResolvedValue({ ask_booking_ids: ['b1'] });
    await expect(fetchCancelAsksWho('tok', ['b1'])).resolves.toEqual({ asks: true, message: null });
  });

  it('is null when the call fails, or answers in another shape, or there is no token', async () => {
    mockApiFetch.mockRejectedValue(new Error('offline'));
    await expect(fetchCancelAsksWho('tok', ['b1'])).resolves.toBeNull();
    mockApiFetch.mockResolvedValue({});
    await expect(fetchCancelAsksWho('tok', ['b1'])).resolves.toBeNull();
    await expect(fetchCancelAsksWho(null, ['b1'])).resolves.toBeNull();
  });
});
