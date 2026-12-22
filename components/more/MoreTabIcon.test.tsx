/** VI-18 (UX audit): the count never hides the More icon, and stops at 9+. */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MoreTabIcon } from '@/components/more/MoreTabIcon';

const badge = () => screen.queryByTestId('more-tab-badge', { includeHiddenElements: true });
const text = (t: string) => screen.queryByText(t, { includeHiddenElements: true });

it('draws no badge with nothing waiting', async () => {
  await render(<MoreTabIcon color="#000" size={24} count={0} />);
  expect(badge()).toBeNull();
});

it('gives a small count as it is, and anything over nine as 9+', async () => {
  const { rerender } = await render(<MoreTabIcon color="#000" size={24} count={9} />);
  expect(text('9')).toBeTruthy();
  await rerender(<MoreTabIcon color="#000" size={24} count={30} />);
  expect(text('9+')).toBeTruthy();
  expect(text('30')).toBeNull();
});

it.each([24, 28])('starts the badge at the centre of a %ipx icon, above it', async (size) => {
  await render(<MoreTabIcon color="#000" size={size} count={30} />);
  const style = StyleSheet.flatten(badge()!.props.style);
  expect(style.left).toBe(size / 2);
  expect(style.right).toBeUndefined();
  expect(style.top).toBeLessThan(0);
});
