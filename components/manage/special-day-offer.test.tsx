/** AS-4 and SE-4 on special days: the offer after opening for longer, and no list we could not load. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import React from 'react';

const mockApiFetch = jest.fn();
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token' }));
jest.mock('@/components/availability/CalendarHoursOffer', () => ({ CalendarHoursOffer: () => null }));
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: null }) }));
jest.mock('@/lib/queries/usePractitioners', () => ({ usePractitioners: () => ({ data: undefined }) }));
jest.mock('@/lib/queries/useServicesManage', () => ({ useManagedServices: () => ({ data: undefined }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: jest.fn(), showToast: jest.fn() }) }));
const mockRefetch = jest.fn();
jest.mock('@/lib/queries/useAvailabilityBlocks', () => ({
  useAvailabilityBlocks: () => ({ data: undefined, isLoading: false, isError: true, isPaused: false, refetch: mockRefetch }),
  useDeleteBlock: () => ({ mutate: jest.fn(), isPending: false }),
  useCreateBlock: () => ({ mutate: jest.fn(), isPending: false }),
  usePatchBlock: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock('@/components/ui/Sheet', () => ({ Sheet: () => null }));
import { AvailabilityBlocksSection } from '@/components/manage/AvailabilityBlocksSection';
import { useSpecialDayCalendarOffer } from '@/components/manage/useSpecialDayCalendarOffer';

const THU = '2026-12-24';
const hours = [{ start: '09:00', end: '17:00' }];
const hannah = {
  id: 'h', name: 'Hannah', is_active: true, calendar_type: 'practitioner',
  working_hours: { '1': hours, '2': hours, '3': hours, '4': hours, '5': hours },
};
const longer = (service_id: string | null = null) => ({
  id: 'b1', service_id, block_type: 'amended_hours', date_start: THU, date_end: THU,
  time_start: null, time_end: null, override_periods: [{ open: '09:00', close: '20:00' }],
});
const openingHours = Object.fromEntries(
  ['1', '2', '3', '4', '5'].map((d) => [d, { periods: [{ open: '09:00', close: '17:00' }] }]),
);

type Card = { props: { offers: { days: { key: string }[] }[]; total: number } } | null;
async function offerAfter(block = longer()): Promise<Card> {
  const { result } = await renderHook(() => useSpecialDayCalendarOffer());
  await act(async () => {
    await result.current.offerDates({
      openingHours, blocksBefore: [], blocksAfter: [block], from: THU, to: THU,
    } as never);
  });
  return result.current.offerCard as Card;
}
const server = (periods: unknown[] | Error, roster: unknown = { practitioners: [hannah] }) =>
  mockApiFetch.mockImplementation(async (path: string) => {
    const answer = path.includes('practitioner-leave') ? (periods instanceof Error ? periods : { periods }) : roster;
    if (answer instanceof Error) throw answer;
    return answer;
  });

beforeEach(() => jest.clearAllMocks());

it('offers the calendars that are open for less than the business that day', async () => {
  server([]);
  const card = await offerAfter();
  expect(card!.props.offers[0]!.days[0]!.key).toBe(THU);
  expect(card!.props.total).toBe(1);
});

it('makes no offer for somebody who has the day off', async () => {
  server([{ practitioner_id: 'h', start_date: THU, end_date: THU }]);
  expect(await offerAfter()).toBeNull();
});

it('makes no offer for hours that are for one service only', async () => {
  server([]);
  expect(await offerAfter(longer('service-1'))).toBeNull();
});

it('still offers when time off could not be read, and offers nothing without the calendars', async () => {
  server(new Error('offline'));
  expect(await offerAfter()).not.toBeNull();
  server([], new Error('offline'));
  expect(await offerAfter()).toBeNull();
});

it('says the special days could not be loaded, not that there are none', async () => {
  await render(<AvailabilityBlocksSection isAdmin />);
  await act(async () => fireEvent.press(screen.getByText('Try again')));
  expect(mockRefetch).toHaveBeenCalled();
});
