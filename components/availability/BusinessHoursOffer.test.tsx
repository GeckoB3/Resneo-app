/** AS-4: nothing changes until the button, only an admin gets one, and a failure can be tried again. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

const mockMutate = jest.fn();
let mockSuccess = false;
jest.mock('@/lib/queries/useOpenBusinessForLonger', () => ({
  useOpenBusinessForLonger: () => ({ mutate: mockMutate, isPending: false, isSuccess: mockSuccess }),
}));

import { BusinessHoursOffer } from '@/components/availability/BusinessHoursOffer';
import { ApiError } from '@/lib/api/client';

const offer = {
  days: [{ key: '4', label: 'Thursday', now: [{ start: 540, end: 1020 }], next: [{ start: 540, end: 1200 }] }],
  alsoOpens: ['Zoe'],
};
const show = (canChange: boolean, onDismiss = jest.fn()) =>
  render(<BusinessHoursOffer offer={offer} on="week" calendarName="Hannah" canChange={canChange} onDismiss={onDismiss} />);

beforeEach(() => {
  mockMutate.mockReset();
  mockSuccess = false;
});

it('says what will change and saves only on the button', async () => {
  await show(true);
  expect(screen.getByText(/^Business hours, Thursday/)).toBeTruthy();
  expect(screen.getByText(/Zoe/)).toBeTruthy();
  expect(mockMutate).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByText('Also open the business until 20:00')));
  expect(mockMutate.mock.calls[0]![0]).toEqual({ offer, on: 'week' });
});

it('keeps the question open after a refusal, with a way to try again', async () => {
  mockMutate.mockImplementation((_input, { onError }) => onError(new ApiError('Those hours are locked.', 409)));
  await show(true);
  await act(async () => fireEvent.press(screen.getByText('Also open the business until 20:00')));
  expect(screen.getByText('Those hours are locked.')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText('Try again')));
  expect(mockMutate).toHaveBeenCalledTimes(2);
});

it('tells a team member who to ask, with no button to change the business', async () => {
  const onDismiss = jest.fn();
  await show(false, onDismiss);
  expect(screen.getByText(/Ask an admin/)).toBeTruthy();
  expect(screen.queryByText(/Also open/)).toBeNull();
  await act(async () => fireEvent.press(screen.getByText('Dismiss')));
  expect(onDismiss).toHaveBeenCalled();
});

it('says when it is done', async () => {
  mockSuccess = true;
  await show(true);
  expect(screen.getByText(/^Done\. Your business is open/)).toBeTruthy();
});
