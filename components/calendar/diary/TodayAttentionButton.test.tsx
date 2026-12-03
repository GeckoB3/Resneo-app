import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
let mockCount = 0;
jest.mock('@/lib/queries/useNeedsAttentionCount', () => ({ useNeedsAttentionCount: () => mockCount }));

import { TodayAttentionButton } from '@/components/calendar/diary/TodayAttentionButton';

beforeEach(() => mockPush.mockClear());

describe("the Calendar's sun icon (AP-6)", () => {
  it('shows no badge when nothing needs attention', async () => {
    mockCount = 0;
    await render(<TodayAttentionButton />);
    expect(screen.queryByTestId('today-attention-badge', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByLabelText('Open Today overview')).toBeTruthy();
  });

  it('shows the count and says it to screen readers', async () => {
    mockCount = 2;
    await render(<TodayAttentionButton />);
    // The badge is decoration, hidden from screen readers: the count is in the button's name.
    expect(screen.getByTestId('today-attention-badge', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('2', { includeHiddenElements: true })).toBeTruthy();
    const button = screen.getByLabelText('Open Today overview, 2 things need your attention');
    await act(async () => {
      fireEvent.press(button);
    });
    expect(mockPush).toHaveBeenCalledWith('/today');
  });
});
