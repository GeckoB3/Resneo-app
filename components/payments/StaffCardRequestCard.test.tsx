/**
 * Booking Settings, "Card requests on staff bookings" (web 17 Dec 2026): the switch shows whether
 * "Send a card request" starts on, and saves `staff_card_request_off`.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockMutate = jest.fn();
let mockFlags: Record<string, boolean> = {};
jest.mock('@/lib/queries/useVenueSettings', () => ({
  useUpdateFeatureFlags: () => ({ mutateAsync: mockMutate, isPending: false }),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ featureFlags: { raw: {}, resolved: mockFlags } }),
}));
const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

import { StaffCardRequestCard, STAFF_CARD_REQUEST_COPY } from '@/components/payments/StaffCardRequestCard';

beforeEach(() => {
  mockMutate.mockReset().mockResolvedValue({});
  mockToast.success.mockReset();
  mockToast.error.mockReset();
  mockFlags = {};
});

it('is on by default and saves "starts off" when turned off', async () => {
  await render(<StaffCardRequestCard />);
  const sw = screen.getByTestId('staff-card-request-switch');
  expect(sw.props.value).toBe(true);
  await fireEvent(sw, 'valueChange', false);
  await waitFor(() => expect(mockMutate).toHaveBeenCalledWith({ staff_card_request_off: true }));
  expect(mockToast.success).toHaveBeenCalledWith(STAFF_CARD_REQUEST_COPY.savedOff);
});

it('shows off when the business set it, and turns it back on', async () => {
  mockFlags = { staff_card_request_off: true };
  await render(<StaffCardRequestCard />);
  const sw = screen.getByTestId('staff-card-request-switch');
  expect(sw.props.value).toBe(false);
  expect(screen.getByText(new RegExp(STAFF_CARD_REQUEST_COPY.offLine.slice(0, 30)))).toBeTruthy();
  await fireEvent(sw, 'valueChange', true);
  await waitFor(() => expect(mockMutate).toHaveBeenCalledWith({ staff_card_request_off: false }));
});
