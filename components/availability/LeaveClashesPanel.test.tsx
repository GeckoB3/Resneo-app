import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

import { LeaveClashesPanel } from '@/components/availability/LeaveClashesPanel';

const list = {
  clashes: [
    { key: 'k1', booking_id: 'b1', booking_date: '2026-12-15', booking_time: '10:00', end_time: '11:00', client_name: 'Ada', service_name: 'Cut' },
  ],
  total: 3,
  truncated: false,
};

function setup(mode: 'confirm' | 'saved') {
  const handlers = { onConfirm: jest.fn(), onBack: jest.fn(), onOpenBooking: jest.fn(), onDone: jest.fn() };
  return { handlers, view: render(<LeaveClashesPanel mode={mode} list={list} {...handlers} />) };
}

it('asks before saving over appointments, with Save time off and Go back', async () => {
  const { handlers, view } = setup('confirm');
  await view;
  expect(screen.getByText('These 3 appointments are in that time')).toBeTruthy();
  expect(screen.getByText('And 2 more.')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByText('Save time off'));
  });
  expect(handlers.onConfirm).toHaveBeenCalled();
  await act(async () => {
    fireEvent.press(screen.getByText('Go back'));
  });
  expect(handlers.onBack).toHaveBeenCalled();
});

it('after saving, lists what is still in that time, each opening the appointment', async () => {
  const { handlers, view } = setup('saved');
  await view;
  expect(screen.getByText('Time off saved. 3 appointments are still in that time.')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Tue 15 Dec, 10:00–11:00, Ada · Cut'));
  });
  expect(handlers.onOpenBooking).toHaveBeenCalledWith('b1');
  expect(screen.queryByText('Save time off')).toBeNull();
});
