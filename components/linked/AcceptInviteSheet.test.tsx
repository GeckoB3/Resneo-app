/**
 * "Have an invite link?": both kinds of link land here, a business's own link (`?invite=`) and an
 * invitation made for this one (`/invite/<token>`, UX audit CO-2).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { AcceptInviteSheet, invitationTokenIn } from '@/components/linked/AcceptInviteSheet';

jest.mock('@/components/ui/Sheet', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? <View>{children}</View> : null),
  };
});
jest.mock('@/lib/haptics', () => ({ hapticTap: jest.fn(), hapticSuccess: jest.fn() }));
const mockVerify = jest.fn();
jest.mock('@/lib/queries/useLinkedVenues', () => ({
  useVerifyInvite: (token: string) => {
    mockVerify(token);
    return { data: undefined, isError: false, isFetching: false, refetch: jest.fn() };
  },
}));

const paste = async (text: string) => {
  const onInvitation = jest.fn();
  await render(<AcceptInviteSheet visible onClose={jest.fn()} onVerified={jest.fn()} onInvitation={onInvitation} />);
  await fireEvent.changeText(screen.getByLabelText(/link/i), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  return onInvitation;
};

describe('AcceptInviteSheet', () => {
  beforeEach(() => mockVerify.mockClear());

  it('opens an invitation made for this business, rather than checking it as the other kind', async () => {
    const onInvitation = await paste(' https://www.resneo.com/invite/tok_1-A?x=1 ');
    expect(onInvitation).toHaveBeenCalledWith('tok_1-A');
    expect(mockVerify).not.toHaveBeenCalledWith(expect.stringMatching(/./));
  });

  it("still checks a business's own link", async () => {
    const onInvitation = await paste('https://app.resneo.com/dashboard/linked-accounts?invite=abc');
    expect(onInvitation).not.toHaveBeenCalled();
    expect(mockVerify).toHaveBeenLastCalledWith('abc');
  });

  it('finds no invitation in anything else', () => {
    expect(invitationTokenIn('abc')).toBeNull();
    expect(invitationTokenIn('https://www.resneo.com/invite/')).toBeNull();
  });
});
