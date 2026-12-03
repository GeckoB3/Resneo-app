/**
 * The Reports date chips (web UX review AX-9): each is a 44pt target and says whether it is the
 * range in use, so VoiceOver and TalkBack read "30 days, selected". They were about 24pt tall and
 * announced nothing.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { RangePresetChips } from '@/components/reports/RangePresetChips';
import { minTouchTarget } from '@/theme/index';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

function chip(label: string) {
  return screen.getByRole('button', { name: label });
}

describe('RangePresetChips', () => {
  it('offers the three ranges and Custom, in that order', async () => {
    await render(<RangePresetChips value="30d" onChange={jest.fn()} />);
    const labels = ['7 days', '30 days', '90 days', 'Custom'];
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(4);
    labels.forEach((label, i) => expect(buttons[i]).toBe(chip(label)));
  });

  it('announces which range is selected', async () => {
    await render(<RangePresetChips value="30d" onChange={jest.fn()} />);
    expect(chip('30 days').props.accessibilityState).toMatchObject({ selected: true });
    expect(chip('7 days').props.accessibilityState).toMatchObject({ selected: false });
    expect(chip('Custom').props.accessibilityState).toMatchObject({ selected: false });
  });

  it('gives every chip a 44pt target', async () => {
    await render(<RangePresetChips value="custom" onChange={jest.fn()} />);
    for (const label of ['7 days', '30 days', '90 days', 'Custom']) {
      const raw = chip(label).props.style;
      const style = StyleSheet.flatten(typeof raw === 'function' ? raw({ pressed: false }) : raw);
      expect(style.minHeight).toBeGreaterThanOrEqual(minTouchTarget);
    }
  });

  it('reports the range chosen', async () => {
    const onChange = jest.fn();
    await render(<RangePresetChips value="30d" onChange={onChange} />);
    fireEvent.press(chip('7 days'));
    fireEvent.press(chip('Custom'));
    expect(onChange.mock.calls).toEqual([['7d'], ['custom']]);
  });
});
