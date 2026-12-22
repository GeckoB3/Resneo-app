/** AS-14 (UX audit): an old link says what happened and names the way back by side. */
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ replace: mockReplace }),
}));

let mockMode = 'staff';
jest.mock('@/lib/mode/useAppMode', () => ({ useAppMode: () => ({ mode: mockMode }) }));

import NotFoundScreen from '@/app/+not-found';

beforeEach(() => mockReplace.mockClear());

it.each([
  ['staff', 'Go to my diary'],
  ['customer', 'Go to my bookings'],
  ['resolving', 'Go to the start'],
])('for %s offers "%s"', async (mode, label) => {
  mockMode = mode;
  await render(<NotFoundScreen />);
  expect(screen.getByText('The link may be old, or the page may have moved.')).toBeTruthy();
  expect(screen.queryByText('Go to Today')).toBeNull();
  await fireEvent.press(screen.getByText(label));
  expect(mockReplace).toHaveBeenCalledWith('/');
});
