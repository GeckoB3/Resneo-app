/** A settings screen with no signal must not show its skeleton for ever. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ScreenWaiting } from '@/components/ui/ScreenWaiting';

it('waits while the business is loading', async () => {
  await render(<ScreenWaiting failed={false} onRetry={jest.fn()} />);
  expect(screen.queryByText('We could not load your business')).toBeNull();
});

it('says the load failed, and asks again', async () => {
  const onRetry = jest.fn();
  await render(<ScreenWaiting failed onRetry={onRetry} />);
  expect(screen.getByText('We could not load your business')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByText('Try again')));
  expect(onRetry).toHaveBeenCalled();
});
