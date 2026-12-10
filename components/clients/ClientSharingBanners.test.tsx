/**
 * The host's prompt to set up shared client lists on the Clients list (web discoverability plan
 * §2.1): Set it up opens Clients on the one-step offer; Not now hides it for good.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));

const mockCalls: { path: string; method: string; body: unknown }[] = [];
let mockSummary: Record<string, unknown> = {};
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, options: { method?: string; body?: string } = {}) => {
    const method = options.method ?? 'GET';
    mockCalls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined });
    return Promise.resolve(method === 'POST' ? { ok: true } : mockSummary);
  },
}));

import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { ClientSharingBanners } from './ClientSharingBanners';

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <ClientSharingBanners />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const base = {
  collectiveId: 'c1',
  offered: false,
  state: 'undecided',
  started: false,
  showNudge: false,
  toCheck: 0,
  canManage: true,
  isHost: true,
  showHostOffer: true,
};

beforeEach(() => {
  mockCalls.length = 0;
  mockPush.mockReset();
  mockSummary = { ...base };
});

describe("the host's prompt on the Clients list", () => {
  it('opens Clients on the one-step offer', async () => {
    await show();
    expect(screen.getByText(clientSharingCopy('cs.host.prompt'))).toBeTruthy();
    fireEvent.press(screen.getByText(clientSharingCopy('cs.host.setUp')));
    expect(mockPush).toHaveBeenCalledWith('/collective-area?tab=clients&offer=1');
  });

  it('hides for good on Not now', async () => {
    await show();
    await act(async () => {
      fireEvent.press(screen.getByText(clientSharingCopy('cs.host.notNow')));
    });
    expect(mockCalls.find((c) => c.path.endsWith('/client-sharing/dismiss'))?.body).toEqual({ what: 'nudge' });
  });

  it('shows nothing once offered, or from an older server', async () => {
    mockSummary = { ...base, showHostOffer: undefined };
    await show();
    expect(screen.queryByTestId('client-sharing-host-offer')).toBeNull();
  });
});
