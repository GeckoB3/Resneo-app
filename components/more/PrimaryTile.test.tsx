import { render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));

import { PrimaryTile } from '@/components/more/PrimaryTile';

const base = {
  icon: 'sun.max.fill' as const,
  tint: '#F59E0B',
  label: 'Today',
  hint: "Today's appointments, takings and anything to sort out",
  onPress: jest.fn(),
};

describe("More tab's Today tile (AP-13)", () => {
  it('says how many things need attention, with a count', async () => {
    await render(<PrimaryTile {...base} attention={{ count: '2', line: '2 things need your attention' }} />);
    expect(screen.getByText('2 things need your attention')).toBeTruthy();
    expect(screen.getByLabelText('Today, 2 things need your attention')).toBeTruthy();
  });

  it('says nothing extra when nothing waits', async () => {
    await render(<PrimaryTile {...base} />);
    expect(screen.queryByTestId('primary-tile-attention')).toBeNull();
    expect(screen.getByLabelText('Today')).toBeTruthy();
  });
});
