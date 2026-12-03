/**
 * Text size (web UX review AX-8): text grows to twice its size with the phone's setting, except
 * inside a fixed-size layout, which keeps the old 130% cap.
 */
import { render, screen } from '@testing-library/react-native';

import { FixedTextScale, Text } from '@/components/ui/Text';
import { DEFAULT_FONT_SCALE_MAX, FIXED_LAYOUT_FONT_SCALE } from '@/lib/ui/font-scale';

function multiplierOf(label: string): unknown {
  return screen.getByText(label).props.maxFontSizeMultiplier;
}

describe('Text font scaling', () => {
  it('lets body text grow to twice its size', async () => {
    await render(<Text>Body</Text>);
    expect(DEFAULT_FONT_SCALE_MAX).toBe(2);
    expect(multiplierOf('Body')).toBe(2);
  });

  it('keeps the 130% cap for a fixed layout', async () => {
    await render(<Text fixedLayout>Gutter</Text>);
    expect(FIXED_LAYOUT_FONT_SCALE).toBe(1.3);
    expect(multiplierOf('Gutter')).toBe(1.3);
  });

  it('caps every Text inside a FixedTextScale region', async () => {
    await render(
      <FixedTextScale>
        <Text>Bar name</Text>
        <Text variant="caption">10:00</Text>
      </FixedTextScale>,
    );
    expect(multiplierOf('Bar name')).toBe(1.3);
    expect(multiplierOf('10:00')).toBe(1.3);
  });

  it('still honours an explicit multiplier from the caller', async () => {
    await render(
      <FixedTextScale>
        <Text maxFontSizeMultiplier={1}>Exact</Text>
      </FixedTextScale>,
    );
    expect(multiplierOf('Exact')).toBe(1);
  });

  it('leaves text outside the region at the default', async () => {
    await render(
      <>
        <FixedTextScale>
          <Text>Inside</Text>
        </FixedTextScale>
        <Text>Outside</Text>
      </>,
    );
    expect(multiplierOf('Inside')).toBe(1.3);
    expect(multiplierOf('Outside')).toBe(2);
  });
});
