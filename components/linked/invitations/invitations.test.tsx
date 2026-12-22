/**
 * Inviting a business that may not be on ResNeo yet (UX audit CO-2, CO-3), and "Also invite" on the
 * receipt of an accepted link (CO-14): over the real query hooks, with the server answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Share } from 'react-native';

import { InviteAfterAccept } from '@/components/linked/invitations/InviteAfterAccept';
import { InviteSomeoneNew } from '@/components/linked/invitations/InviteSomeoneNew';
import { InvitedNotSignedUp } from '@/components/linked/invitations/InvitedNotSignedUp';
import { OpenInvitationSheet } from '@/components/linked/invitations/OpenInvitationSheet';
import { ApiError } from '@/lib/api/client';
import type { BusinessInvitation, InvitationPreview } from '@/types/business-invitations';

jest.mock('@/components/ui/Sheet', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? <View>{children}</View> : null),
  };
});
jest.mock('@/lib/haptics', () => ({ hapticSuccess: jest.fn(), hapticTap: jest.fn(), hapticWarning: jest.fn(), hapticSelect: jest.fn() }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Image: ({ accessibilityLabel }: { accessibilityLabel?: string }) => <View accessibilityLabel={accessibilityLabel} /> };
});
const mockCopy = jest.fn((..._a: unknown[]) => Promise.resolve(true));
jest.mock('expo-clipboard', () => ({ setStringAsync: (...a: unknown[]) => mockCopy(...a) }));
jest.mock('@/components/linked/setup/JoinCollectiveSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    JoinCollectiveSheet: (p: { visible: boolean; collectiveId: string }) => (p.visible ? <Text>{`Join ${p.collectiveId}`}</Text> : null),
  };
});
const mockLinkSheet = jest.fn();
jest.mock('@/components/linked/setup/LinkSetupSheet', () => ({
  LinkSetupSheet: (p: { visible: boolean }) => {
    if (p.visible) mockLinkSheet(p);
    return null;
  },
}));
type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockAnswer: (call: Call) => unknown;
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: async (path: string, init: { method?: string; body?: string }) => {
    const call = { path, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null };
    mockCalls.push(call);
    return mockAnswer(call);
  },
}));

const ROUTE = '/api/venue/account-links/invitations';
const priya: BusinessInvitation = {
  id: 'inv-1',
  name: 'Priya',
  collective: { id: 'col-1', name: 'The Old Bank' },
  created_at: '2026-12-01T09:00:00Z',
  last_sent_at: '2026-12-01T09:00:00Z',
  expires_at: '2026-12-31T09:00:00Z',
  expired: false,
  url: 'https://www.resneo.com/invite/tok-1',
  message: 'Join us: https://www.resneo.com/invite/tok-1',
  subject: 'Join The Old Bank',
};
const list = (invitations: BusinessInvitation[] = [], over = {}) => ({
  available: true,
  max: 20,
  collective: { id: 'col-1', name: 'The Old Bank' },
  invitations,
  ...over,
});

let client: QueryClient;
const show = (ui: ReactElement) => render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mockCalls.length = 0;
  mockCopy.mockClear();
  mockLinkSheet.mockClear();
});
afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
});

describe('InviteSomeoneNew', () => {
  it('makes an invitation to the collective this business hosts, then hands it to the phone to send', async () => {
    mockAnswer = (c) => (c.method === 'POST' ? { invitation: { ...priya, qr_data_url: 'data:image/png;base64,AA' } } : list());
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
    await show(<InviteSomeoneNew />);
    await waitFor(() => expect(screen.getByTestId('invite-someone-new')).toBeTruthy());

    // Pressed with no name: it says what is missing, and asks the server nothing.
    await fireEvent.press(screen.getByRole('button', { name: 'Create invitation' }));
    expect(screen.getByText('Type a name first.')).toBeTruthy();
    expect(mockCalls.some((c) => c.method === 'POST')).toBe(false);

    await fireEvent.changeText(screen.getByLabelText('Who are you inviting?'), ' Priya ');
    await fireEvent.press(screen.getByRole('button', { name: 'Create invitation' }));
    await waitFor(() => expect(screen.getByTestId('share-invitation')).toBeTruthy());
    expect(mockCalls.find((c) => c.method === 'POST')).toEqual({ path: ROUTE, method: 'POST', body: { name: 'Priya', collective_id: 'col-1' } });
    expect(screen.getByLabelText('QR code that opens the invitation for Priya')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Send the invitation' }));
    // The message holds the address, so it is not given twice.
    expect(share.mock.calls[0][0]).toEqual({ message: priya.message, title: priya.subject });
    await fireEvent.press(screen.getByRole('button', { name: 'Copy link' }));
    expect(mockCopy).toHaveBeenCalledWith(priya.url);
  });

  it('offers the link to copy when the phone cannot open its share options', async () => {
    mockAnswer = (c) => (c.method === 'POST' ? { invitation: priya } : list());
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('no'));
    await show(<InviteSomeoneNew />);
    await waitFor(() => expect(screen.getByTestId('invite-someone-new')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Who are you inviting?'), 'Priya');
    await fireEvent.press(screen.getByRole('button', { name: 'Create invitation' }));
    await waitFor(() => expect(screen.getByTestId('share-invitation')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Send the invitation' }));
    await waitFor(() => expect(screen.getByText(/Copy the link instead/)).toBeTruthy());
  });

  it.each([
    ['a server from before invitations', () => { throw new ApiError('Not found', 404); }],
    ['a server whose table is not there yet', () => list([], { available: false })],
  ])('shows nothing on %s', async (_name, answer) => {
    mockAnswer = answer;
    await show(
      <>
        <InviteSomeoneNew />
        <InvitedNotSignedUp show="all" />
      </>,
    );
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(mockCalls.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('InvitedNotSignedUp', () => {
  it('resends one, with the ways to send it, and cancels one only after asking', async () => {
    mockAnswer = (c) => {
      if (c.method === 'PATCH') return { invitation: priya };
      if (c.method === 'DELETE') return { ok: true };
      return list([priya]);
    };
    await show(<InvitedNotSignedUp show="collective" />);
    await waitFor(() => expect(screen.getByText('Priya')).toBeTruthy());
    expect(screen.getByText('Sent 1 December. Works until 31 December.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Resend the invitation to Priya' }));
    await waitFor(() => expect(screen.getByTestId('share-invitation')).toBeTruthy());
    expect(mockCalls.find((c) => c.method === 'PATCH')).toEqual({ path: `${ROUTE}/inv-1`, method: 'PATCH', body: { action: 'resend' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel the invitation to Priya' }));
    expect(mockCalls.some((c) => c.method === 'DELETE')).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel invitation' }));
    await waitFor(() => expect(mockCalls.some((c) => c.method === 'DELETE' && c.path === `${ROUTE}/inv-1`)).toBe(true));
  });

  it('keeps invitations to link out of Manage Collective', async () => {
    mockAnswer = () => list([{ ...priya, name: 'Leah', collective: null }]);
    await show(<InvitedNotSignedUp show="collective" />);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByText('Leah')).toBeNull();
  });

  it('says so when the list did not load, and tries again', async () => {
    mockAnswer = () => { throw new ApiError('Down', 500); };
    await show(<InvitedNotSignedUp show="all" />);
    await waitFor(() => expect(screen.getByText('We could not load your invitations.')).toBeTruthy());
    mockAnswer = () => list([priya]);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('Priya')).toBeTruthy());
  });
});

describe('OpenInvitationSheet', () => {
  const preview = (over: Partial<InvitationPreview> = {}): InvitationPreview => ({
    kind: 'collective',
    host_name: 'Aura',
    host_slug: 'aura',
    collective: { id: 'col-1', name: 'The Old Bank' },
    venue_name: 'Priya Brows',
    status: 'open',
    reason: null,
    ...over,
  });
  const onDone = jest.fn();
  const open = () =>
    show(
      <OpenInvitationSheet
        token="tok 1"
        venueName="Priya Brows"
        venueSlug="priya-brows"
        onDone={onDone}
        onOpenLink={jest.fn()}
        onReviewRequest={jest.fn()}
      />,
    );
  beforeEach(() => onDone.mockClear());

  it('says who asked and for which business, takes it up on Continue, and opens the ordinary Join', async () => {
    mockAnswer = (c) => (c.method === 'POST' ? { ok: true, next: 'join', collective_id: 'col-1' } : { invitation: preview() });
    await open();
    await waitFor(() => expect(screen.getByText('Aura has invited you to join The Old Bank with Priya Brows.')).toBeTruthy());
    expect(mockCalls[0].path).toBe(`${ROUTE}/open?token=tok%201`);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByText('Join col-1')).toBeTruthy());
    expect(mockCalls.find((c) => c.method === 'POST')).toEqual({ path: `${ROUTE}/open`, method: 'POST', body: { token: 'tok 1' } });
  });

  it('goes straight to Join when it was taken up before', async () => {
    mockAnswer = () => ({ invitation: preview({ status: 'answered' }) });
    await open();
    await waitFor(() => expect(screen.getByText('Join col-1')).toBeTruthy());
    expect(mockCalls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('uses an invitation to link only once the request has gone', async () => {
    mockAnswer = (c) =>
      c.method === 'POST' ? { ok: true, next: 'link', host_slug: 'aura' } : { invitation: preview({ kind: 'link', collective: null }) };
    await open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(mockLinkSheet).toHaveBeenCalled());
    const props = mockLinkSheet.mock.calls.at(-1)![0] as { prefill: unknown; onSent: () => void };
    expect(props.prefill).toEqual({ slug: 'aura', name: 'Aura' });
    expect(mockCalls.some((c) => c.method === 'POST')).toBe(false);
    await act(async () => props.onSent());
    await waitFor(() => expect(mockCalls.some((c) => c.method === 'POST')).toBe(true));
  });

  it('forgets it on "No, thank you", and keeps it on "Not now"', async () => {
    mockAnswer = (c) => (c.method === 'DELETE' ? { ok: true } : { invitation: preview() });
    await open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Not now' })).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(mockCalls.some((c) => c.method === 'DELETE')).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'No, thank you' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(2));
    expect(mockCalls.some((c) => c.method === 'DELETE' && c.path.startsWith(`${ROUTE}/open?token=`))).toBe(true);
  });

  it('gives the reason and no Continue when it cannot be taken up', async () => {
    mockAnswer = () => ({ invitation: preview({ status: 'blocked', reason: 'You are already in another collective.' }) });
    await open();
    await waitFor(() => expect(screen.getByText('You are already in another collective.')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    // It can still be put away, or the banner would go on offering it.
    mockAnswer = (c) => (c.method === 'DELETE' ? { ok: true } : { invitation: preview({ status: 'blocked', reason: 'No.' }) });
    await fireEvent.press(screen.getByRole('button', { name: 'No, thank you' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(mockCalls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it.each([
    [500, true],
    [410, false],
  ])('answers a %s with the reason, and Try again only when that could help', async (status, again) => {
    mockAnswer = () => { throw new ApiError('It did not open.', status); };
    await open();
    await waitFor(() => expect(screen.getByText('It did not open.')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(again);
  });
});

describe('InviteAfterAccept (CO-14)', () => {
  const words = { linkId: 'l1', venue: 'Priya Brows', collective: { id: 'col-1', name: 'The Old Bank', blocked: null } };

  it('says it went', async () => {
    await show(<InviteAfterAccept {...words} fullAccess outcome={{ id: 'col-1', name: 'The Old Bank', invited: true }} />);
    expect(screen.getByText('You are linked with Priya Brows, and we have asked them to join The Old Bank.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends one that did not go again, on the link already accepted', async () => {
    mockAnswer = () => ({ invited_to: { id: 'col-1', name: 'The Old Bank', invited: true } });
    await show(
      <InviteAfterAccept {...words} fullAccess outcome={{ id: 'col-1', name: 'The Old Bank', invited: false, error: 'Busy.' }} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Send the invitation again' }));
    await waitFor(() => expect(screen.getByText(/we have asked them to join The Old Bank/)).toBeTruthy());
    expect(mockCalls[0]).toEqual({ path: '/api/venue/account-links/l1', method: 'PATCH', body: { action: 'accept', invite_to: 'col-1' } });
  });

  it('offers to change a link that is too narrow, rather than an invitation that would be refused', async () => {
    const onChangeLink = jest.fn();
    await show(<InviteAfterAccept {...words} fullAccess={false} outcome={null} onChangeLink={onChangeLink} />);
    expect(screen.queryByRole('button', { name: /^Invite / })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Change the link' }));
    expect(onChangeLink).toHaveBeenCalledWith('l1');
  });
});
