/**
 * "What needs you" on Manage collective: the host's row to set up shared client lists before they
 * are offered (web discoverability plan §2.1).
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/queries/useCollectiveLinks', () => ({ useLinkTodos: () => ({ data: [] }) }));

import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { LinkTodosCard } from './LinkTodosCard';

const actions = (over: Record<string, unknown> = {}) => ({
  askedBy: null,
  toCheck: 0,
  hostOffer: true,
  onShare: jest.fn(),
  onNotNow: jest.fn(),
  onCheck: jest.fn(),
  onSetUp: jest.fn(),
  onNotNowSetUp: jest.fn(),
  sharing: false,
  dismissing: false,
  ...over,
});

describe("the host's Set it up row", () => {
  it('sets it up or hides it', async () => {
    const a = actions();
    await act(async () => {
      render(<LinkTodosCard clientSharing={a} />);
    });
    expect(screen.getByText(clientSharingCopy('cs.host.prompt'))).toBeTruthy();
    fireEvent.press(screen.getByText(clientSharingCopy('cs.host.setUp')));
    expect(a.onSetUp).toHaveBeenCalled();
    fireEvent.press(screen.getByText(clientSharingCopy('cs.host.notNow')));
    expect(a.onNotNowSetUp).toHaveBeenCalled();
  });

  it('is not drawn without the row', async () => {
    await act(async () => {
      render(<LinkTodosCard clientSharing={actions({ hostOffer: false, toCheck: 2 })} />);
    });
    expect(screen.queryByTestId('client-sharing-host-offer-todo')).toBeNull();
  });
});
