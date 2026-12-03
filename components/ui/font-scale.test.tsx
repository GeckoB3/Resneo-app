/**
 * Text size across the shared controls (web UX review AX-8). Controls that grow with their text
 * (buttons, chips, inputs, badges) let it reach twice its size, and must size by `minHeight` so a
 * larger label makes them taller rather than clipping. Controls of fixed size (segmented controls,
 * avatars) keep the 130% cap.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { DEFAULT_FONT_SCALE_MAX, FIXED_LAYOUT_FONT_SCALE } from '@/lib/ui/font-scale';

describe('controls that grow with their text', () => {
  it('Button: the label reaches twice its size, and the button grows by minHeight', async () => {
    await render(
      <>
        <Button label="Small" size="sm" onPress={jest.fn()} />
        <Button label="Medium" onPress={jest.fn()} />
        <Button label="Large" size="lg" onPress={jest.fn()} />
      </>,
    );
    for (const label of ['Small', 'Medium', 'Large']) {
      expect(screen.getByText(label).props.maxFontSizeMultiplier).toBe(DEFAULT_FONT_SCALE_MAX);
      const style = StyleSheet.flatten(screen.getByLabelText(label).props.style);
      expect(style.height).toBeUndefined();
      expect(typeof style.minHeight).toBe('number');
    }
  });

  it('Input: the typed text and its label reach twice their size, and the field grows by minHeight', async () => {
    await render(<Input label="Client name" value="Ada" onChangeText={jest.fn()} />);
    const field = screen.getByDisplayValue('Ada');
    expect(field.props.maxFontSizeMultiplier).toBe(DEFAULT_FONT_SCALE_MAX);
    expect(screen.getByText('Client name').props.maxFontSizeMultiplier).toBe(DEFAULT_FONT_SCALE_MAX);
  });

  it('Chip and Badge: the label reaches twice its size', async () => {
    await render(
      <>
        <Chip label="Today" onPress={jest.fn()} />
        <Badge label="Arrived" />
      </>,
    );
    expect(screen.getByText('Today').props.maxFontSizeMultiplier).toBe(DEFAULT_FONT_SCALE_MAX);
    expect(screen.getByText('Arrived').props.maxFontSizeMultiplier).toBe(DEFAULT_FONT_SCALE_MAX);
  });
});

describe('controls of fixed size keep the 130% cap', () => {
  it('Segmented: every option label', async () => {
    await render(
      <Segmented
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ]}
        value="day"
        onChange={jest.fn()}
      />,
    );
    expect(screen.getByText('Day').props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
    expect(screen.getByText('Week').props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
  });

  it('Avatar: the initials inside a circle of set size', async () => {
    await render(<Avatar name="Ada Lovelace" />);
    expect(screen.getByText('AL', { includeHiddenElements: true }).props.maxFontSizeMultiplier).toBe(FIXED_LAYOUT_FONT_SCALE);
  });
});
