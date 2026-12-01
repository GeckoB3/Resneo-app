/**
 * The Today screen's erasure request count (web PLAT-30): admins only (nobody else asks for the
 * requests), hidden when none wait, and Review opens the Clients list.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
let mockRole = 'admin';
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ data: { staff: { role: mockRole } } }) }));

const mockCalls: string[] = [];
let mockAnswer: unknown = { requests: [], can_resolve: true };
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string) => {
    mockCalls.push(path);
    return Promise.resolve(mockAnswer);
  },
}));

import { ClientErasureRequestsHomeCard } from './ClientErasureRequestsHomeCard';

const req = (n: number) => ({
  id: `req-${n}`,
  guest_id: `guest-${n}`,
  client_name: `Client ${n}`,
  requested_at: '2026-12-01T09:00:00Z',
  reason: 'account_deleted',
});

let client: QueryClient;
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockCalls.length = 0;
  mockPush.mockReset();
  mockRole = 'admin';
  mockAnswer = { requests: [], can_resolve: true };
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => client.clear());

describe('ClientErasureRequestsHomeCard', () => {
  it('shows an admin the count, and Review opens Clients', async () => {
    mockAnswer = { requests: [req(1), req(2), req(3)], can_resolve: true };
    await render(<Wrapper><ClientErasureRequestsHomeCard /></Wrapper>);
    expect(await screen.findByText('3 clients have asked for their details to be deleted')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('client-erasure-requests-review'));
    expect(mockPush).toHaveBeenCalledWith('/clients');
  });

  it('is hidden when none wait', async () => {
    await render(<Wrapper><ClientErasureRequestsHomeCard /></Wrapper>);
    await waitFor(() => expect(mockCalls).toEqual(['/api/venue/client-erasure-requests']));
    expect(screen.queryByText(/asked for their details/)).toBeNull();
  });

  it('is hidden for anyone who is not an admin, and asks nothing', async () => {
    mockRole = 'staff';
    mockAnswer = { requests: [req(1)], can_resolve: false };
    await render(<Wrapper><ClientErasureRequestsHomeCard /></Wrapper>);
    expect(screen.queryByText(/asked for their details/)).toBeNull();
    expect(mockCalls).toHaveLength(0);
  });
});
