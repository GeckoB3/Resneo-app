/**
 * The front door to working with other businesses, and starting a shared booking page on one screen
 * (UX audit CO-6): over the real query hooks, with the server answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import WorkTogetherScreen from '@/app/(app)/work-together/index';
import StartSharedPageScreen from '@/app/(app)/work-together/start';
import { ApiError } from '@/lib/api/client';

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));
const mockGuard = jest.fn();
jest.mock('@/components/ui/DiscardGuard', () => ({
  useLeaveGuard: (options: { dirty: boolean }) => {
    mockGuard(options.dirty);
    return { dialog: null, leave: (go: () => void) => go() };
  },
}));
jest.mock('@/components/ui/Sheet', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? <View>{children}</View> : null),
  };
});
jest.mock('@/lib/haptics', () => ({ hapticSuccess: jest.fn(), hapticTap: jest.fn(), hapticWarning: jest.fn(), hapticSelect: jest.fn() }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true, getWebUrl: () => 'https://www.example.test' }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));
jest.mock('@/providers/VenueProvider', () => ({ useVenueContext: () => ({ venue: { name: 'Aura', slug: 'aura' } }) }));
let mockRole = 'admin';
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ isLoading: false, data: { staff: { role: mockRole } } }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
let mockPicked = { slug: 'bright-cuts', name: 'Bright Cuts' };
jest.mock('@/components/linked/VenuePicker', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { VenuePicker: ({ onPick }: { onPick: (v: unknown) => void }) => <Text onPress={() => onPick(mockPicked)}>Pick it</Text> };
});
jest.mock('@/components/linked/setup/LinkSetupSheet', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { LinkSetupSheet: ({ visible }: { visible: boolean }) => (visible ? <Text>Link wizard</Text> : null) };
});
type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockServer: Record<string, (call: Call) => unknown>;
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: async (path: string, init: { method?: string; body?: string }) => {
    const call = { path, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null };
    mockCalls.push(call);
    const route = Object.keys(mockServer).find((r) => path.split('?')[0] === r);
    if (!route) throw new Error(`Not answered: ${path}`);
    return mockServer[route]!(call);
  },
}));

const LINKS = '/api/venue/account-links';
const INVITES = '/api/venue/account-links/invitations';
const LOOKUP = '/api/venue/account-links/lookup';
const START = '/api/venue/collectives/start';
const invitation = (name: string) => ({
  id: `inv-${name}`,
  name,
  collective: { id: 'col-1', name: 'The Old Bank' },
  created_at: '2026-12-01T09:00:00Z',
  last_sent_at: '2026-12-01T09:00:00Z',
  expires_at: '2026-12-31T09:00:00Z',
  expired: false,
  url: `https://www.example.test/invite/${name}`,
  message: 'Hi',
  subject: 'Hi',
});
const links = (over = {}) => ({
  eligibility: { feature: true, canCreate: true, reason: null },
  venue: { id: 'v1', name: 'Aura', slug: 'aura' },
  links: [],
  outgoingPendingCount: 0,
  maxOutgoingPending: 10,
  ...over,
});

let client: QueryClient;
const show = (ui: ReactElement) => render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  mockCalls.length = 0;
  mockPush.mockClear();
  mockReplace.mockClear();
  mockGuard.mockClear();
  mockRole = 'admin';
  mockPicked = { slug: 'bright-cuts', name: 'Bright Cuts' };
  mockServer = {
    [LINKS]: () => links(),
    [INVITES]: () => ({ available: true, max: 20, collective: null, invitations: [] }),
    '/api/venue/collectives': () => ({ collectives: [] }),
    '/api/venue/collectives/slug-available': () => ({ available: true, reason: null }),
    [LOOKUP]: () => ({
      found: true,
      name: 'Bright Cuts',
      slug: 'bright-cuts',
      eligible: true,
      reason: null,
      alreadyLinked: false,
      collective: { standing: 'ok', reason: null, detail: null },
    }),
  };
});
afterEach(() => client.clear());

describe('Work together', () => {
  it('offers two choices: one shared booking page, or just links', async () => {
    await show(<WorkTogetherScreen />);
    await waitFor(() => expect(button('Start a shared booking page')).not.toBeDisabled());
    await fireEvent.press(button('Start a shared booking page'));
    expect(mockPush).toHaveBeenCalledWith('/work-together/start');
    await fireEvent.press(button('Link with a business'));
    expect(screen.getByText('Link wizard')).toBeTruthy();
    // Nothing to answer or look over, so no way to an empty list.
    expect(screen.queryByRole('button', { name: 'See your collectives and invitations' })).toBeNull();
  });

  it('goes to the collectives screen on a server that cannot start one in a step', async () => {
    mockServer[INVITES] = () => { throw new ApiError('Not found', 404); };
    await show(<WorkTogetherScreen />);
    await waitFor(() => expect(button('Start a shared booking page')).not.toBeDisabled());
    await fireEvent.press(button('Start a shared booking page'));
    expect(mockPush).toHaveBeenCalledWith('/collectives');
  });

  it('says why neither is possible, and offers neither', async () => {
    mockServer[LINKS] = () => links({ eligibility: { feature: true, canCreate: false, reason: 'Your plan has ended.' } });
    await show(<WorkTogetherScreen />);
    await waitFor(() => expect(screen.getByText('Your plan has ended.')).toBeTruthy());
    expect(button('Start a shared booking page')).toBeDisabled();
    expect(button('Link with a business')).toBeDisabled();
  });

  it('points a business in a collective at Manage Collective', async () => {
    mockServer['/api/venue/collectives'] = () => ({
      collectives: [
        { id: 'col-1', name: 'The Old Bank', status: 'active', serviceModel: 'replicas', isHost: false, hostVenueId: 'v2', myVenueId: 'v1', myMembershipStatus: 'active', activeMemberCount: 2, members: [] },
      ],
    });
    await show(<WorkTogetherScreen />);
    await waitFor(() => expect(screen.getByTestId('already-together')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Start a shared booking page' })).toBeNull();
    await fireEvent.press(button('Go to Manage Collective'));
    expect(mockPush).toHaveBeenCalledWith('/collective-area');
  });

  it('is for admins', async () => {
    mockRole = 'staff';
    await show(<WorkTogetherScreen />);
    expect(screen.getByText('Admins only')).toBeTruthy();
    expect(mockCalls).toEqual([]);
  });
});

describe('Share one booking page', () => {
  const nameIt = async () => {
    await fireEvent.changeText(screen.getByLabelText('Collective name'), 'The Old Bank');
    await waitFor(() => expect(mockCalls.some((c) => c.path.includes('slug=the-old-bank'))).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(client.isFetching()).toBe(0));
  };
  const addBright = async () => {
    await fireEvent.press(button('Find a business'));
    await fireEvent.press(screen.getByText('Pick it'));
    await waitFor(() => expect(mockCalls.some((c) => c.path.startsWith(LOOKUP))).toBe(true));
  };
  const agree = () => fireEvent.press(screen.getByRole('checkbox', { name: 'I understand what each business can see and do.' }));

  it('says what is missing each time it is pressed, and sends nothing until it is all there', async () => {
    mockServer[START] = () => ({ collective: { id: 'col-1', name: 'The Old Bank', slug: 'the-old-bank' }, invited: [], to_send: [invitation('Priya')], not_invited: [] });
    await show(<StartSharedPageScreen />);
    const send = () => fireEvent.press(button('Create and invite'));
    await send();
    expect(screen.getByText('Give it a name first.')).toBeTruthy();
    await nameIt();
    await send();
    expect(screen.getAllByText('Nobody yet. Add at least one person.')).toHaveLength(2);
    await fireEvent.changeText(screen.getByLabelText('Not on ResNeo yet'), 'Priya');
    await fireEvent.press(button('Add'));
    await send();
    expect(screen.getByText('Tick the box to say you understand what each business can see and do.')).toBeTruthy();
    expect(mockCalls.some((c) => c.path === START)).toBe(false);
    await agree();
    await send();
    await waitFor(() => expect(screen.getByTestId('started-shared-page')).toBeTruthy());
  });

  it('creates it with everyone in one request, then shows who was asked and what is left to send', async () => {
    mockServer[START] = () => ({
      collective: { id: 'col-1', name: 'The Old Bank', slug: 'the-old-bank' },
      invited: [{ name: 'Bright Cuts', slug: 'bright-cuts' }],
      to_send: [invitation('Priya'), invitation('Leah')],
      not_invited: [{ name: 'Ash', reason: 'Too many invitations.' }],
    });
    await show(<StartSharedPageScreen />);
    await nameIt();
    await addBright();
    await waitFor(() => expect(screen.getByTestId('shared-page-people')).toBeTruthy());
    for (const name of ['Priya', 'Leah']) {
      await fireEvent.changeText(screen.getByLabelText('Not on ResNeo yet'), name);
      await fireEvent.press(button('Add'));
    }
    // Typed work is not lost by a stray Back.
    expect(mockGuard).toHaveBeenLastCalledWith(true);
    await fireEvent.press(button('Remove Leah'));
    await agree();
    await fireEvent.press(button('Create and invite'));
    await waitFor(() => expect(screen.getByTestId('started-shared-page')).toBeTruthy());
    expect(mockCalls.find((c) => c.path === START)?.body).toEqual({
      name: 'The Old Bank',
      slug: 'the-old-bank',
      businesses: ['bright-cuts'],
      people: ['Priya'],
      access_understood: true,
    });
    expect(mockGuard).toHaveBeenLastCalledWith(false);
    expect(screen.getByText('We have asked Bright Cuts to join.')).toBeTruthy();
    expect(screen.getByText('Ash was not invited: Too many invitations.')).toBeTruthy();
    expect(screen.queryByTestId('share-invitation')).toBeNull();
    await fireEvent.press(button('Send to Priya'));
    expect(screen.getByTestId('share-invitation')).toBeTruthy();
    await fireEvent.press(button('Go to Manage Collective'));
    expect(mockReplace).toHaveBeenCalledWith('/collective-area');
  });

  it.each([
    ['one that cannot be in a collective', { collective: { standing: 'blocked', reason: 'Already part of another collective', detail: null } }, /Already part of another collective/],
    ['one linked with less than full access', { eligible: false, alreadyLinked: true, link: { id: 'l1', state: 'not_full' } }, /linked with less than full access/],
  ])('says why as %s is picked, and leaves it off', async (_name, over, reason) => {
    const found = mockServer[LOOKUP]!({ path: '', method: 'GET', body: null }) as object;
    mockServer[LOOKUP] = () => ({ ...found, ...over });
    await show(<StartSharedPageScreen />);
    await addBright();
    await waitFor(() => expect(screen.getByText(reason)).toBeTruthy());
    expect(screen.queryByTestId('shared-page-people')).toBeNull();
  });

  it('takes one already linked at full access', async () => {
    const found = mockServer[LOOKUP]!({ path: '', method: 'GET', body: null }) as object;
    mockServer[LOOKUP] = () => ({ ...found, eligible: false, reason: 'Already linked', alreadyLinked: true, link: { id: 'l1', state: 'full' } });
    await show(<StartSharedPageScreen />);
    await addBright();
    await waitFor(() => expect(screen.getByTestId('shared-page-people')).toBeTruthy());
  });

  it('asks for nobody by name where the server cannot make invitations', async () => {
    mockServer[INVITES] = () => ({ available: false });
    await show(<StartSharedPageScreen />);
    await waitFor(() => expect(mockCalls.some((c) => c.path === INVITES)).toBe(true));
    await act(async () => undefined);
    expect(button('Find a business')).toBeTruthy();
    expect(screen.queryByLabelText('Not on ResNeo yet')).toBeNull();
  });

  it('keeps everything typed when the server refuses', async () => {
    mockServer[START] = () => { throw new ApiError('Nobody could be invited, so nothing was created.', 409); };
    await show(<StartSharedPageScreen />);
    await nameIt();
    await addBright();
    await waitFor(() => expect(screen.getByTestId('shared-page-people')).toBeTruthy());
    await agree();
    await fireEvent.press(button('Create and invite'));
    await waitFor(() => expect(screen.getByText('Nobody could be invited, so nothing was created.')).toBeTruthy());
    expect(screen.getByDisplayValue('The Old Bank')).toBeTruthy();
    expect(screen.getByText('Bright Cuts')).toBeTruthy();
  });
});
