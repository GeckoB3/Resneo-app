/** Moving a booking with no signal: "no free slots" and an unmarked month are both answers nobody gave. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/components/ui/Sheet', () => ({ Sheet: ({ children }: { children: React.ReactNode }) => children }));

import { ModifyDateStep, ModifyTimeStep } from '@/components/bookings/modify/ModifyBookingSteps';

const target = { date: '2026-12-24' } as never;
const failed = () => ({ isLoading: false, isError: true, refetch: jest.fn() });

it('says the times could not be checked, and asks again', async () => {
  const availability = failed();
  await render(
    <ModifyTimeStep
      date="2026-12-24" effectiveDuration={60} availability={availability} slotPeriods={[]} target={target}
      originalTime="10:00" selectedTime="10:00" setMinutes={jest.fn()} setMode={jest.fn()} onClose={jest.fn()}
    />,
  );
  expect(screen.queryByText(/No free slots/)).toBeNull();
  await act(async () => fireEvent.press(screen.getByText('Try again')));
  expect(availability.refetch).toHaveBeenCalled();
});

const month = (monthQuery: ReturnType<typeof failed>, isVisit: boolean) => (
  <ModifyDateStep
    monthAnchor="2026-12-01" target={target} setMonthAnchor={jest.fn()} today="2026-12-21" date="2026-12-24"
    setDate={jest.fn()} isVisit={isVisit} availableDates={null} monthQuery={monthQuery} timeZone="Europe/London"
    setMode={jest.fn()} onClose={jest.fn()}
  />
);

it('does not draw a month as if every day were free', async () => {
  const monthQuery = failed();
  await render(month(monthQuery, false));
  expect(screen.queryByText('December 2026')).toBeNull();
  await act(async () => fireEvent.press(screen.getByText('Try again')));
  expect(monthQuery.refetch).toHaveBeenCalled();
});

it('still shows the month for a visit, which never asks which days are free', async () => {
  await render(month(failed(), true));
  expect(screen.getByText('December 2026')).toBeTruthy();
});
