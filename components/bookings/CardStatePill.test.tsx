import { render, screen } from '@testing-library/react-native';

import { CardStatePill } from '@/components/bookings/CardStatePill';

/** The card pill reads the server's money_display block first (codebase health plan §2.5). */
const block = (card_state: 'protected' | 'waiting' | 'not_needed' | 'charged' | null) => ({
  v: 1,
  currency: 'GBP',
  word: null,
  paid_in_full: false,
  owes_capture: false,
  deposit_failed: false,
  owes_nothing: false,
  card_state,
  badge: null,
});

describe('CardStatePill', () => {
  it("says the block's card state", async () => {
    await render(<CardStatePill row={{ card_state: 'protected', deposit_status: 'Card Held', money_display: block('waiting') }} />);
    expect(screen.getByText('Waiting for card')).toBeTruthy();
  });

  it('shows nothing when the block says there is no card hold', async () => {
    await render(<CardStatePill row={{ deposit_status: 'Card Held', money_display: block(null) }} />);
    expect(screen.queryByText('Protected')).toBeNull();
  });

  it("without a block, reads the row's card state, else its deposit status", async () => {
    await render(<CardStatePill row={{ card_state: 'charged' }} />);
    expect(screen.getByText('Fee charged')).toBeTruthy();
    screen.unmount();
    await render(<CardStatePill row={{ deposit_status: 'Card Held' }} />);
    expect(screen.getByText('Protected')).toBeTruthy();
  });
});
