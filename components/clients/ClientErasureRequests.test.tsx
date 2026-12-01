/**
 * Erasure requests on the Clients list and the client's screen (web PLAT-30): the box and the strip
 * for an admin (two answers) and anyone else (an admin can answer); "Erase this client" asks first,
 * saying it cannot be undone; "Keep their records" needs a reason; a refused erase shows the
 * server's sentence. Routes are mocked at `apiFetch` with a real QueryClient.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

import { ApiError } from '@/lib/api/client';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/lib/haptics', () => ({
  hapticSelect: jest.fn(),
  hapticSuccess: jest.fn(),
  hapticTap: jest.fn(),
  hapticWarning: jest.fn(),
  hapticError: jest.fn(),
}));
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
const mockToast = { show: jest.fn(), success: jest.fn(), error: jest.fn(), info: jest.fn(), dismiss: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockHandler: (call: Call) => unknown = () => ({});
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, options: { method?: string; body?: string } = {}) => {
    const call = { path, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : undefined };
    mockCalls.push(call);
    try {
      return Promise.resolve(mockHandler(call));
    } catch (e) {
      return Promise.reject(e);
    }
  },
}));

import { ClientErasureRequestStrip, ClientErasureRequestsBox } from './ClientErasureRequests';

function request(n: number) {
  return {
    id: `req-${n}`,
    guest_id: `guest-${n}`,
    client_name: `Client ${n}`,
    requested_at: '2026-12-01T09:00:00Z',
    reason: 'account_deleted',
  };
}

let listAnswer: unknown = { requests: [], can_resolve: true };
let postAnswer: unknown = {};

let client: QueryClient;
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const posts = () => mockCalls.filter((c) => c.method === 'POST');

beforeEach(() => {
  mockCalls.length = 0;
  Object.values(mockToast).forEach((fn) => fn.mockReset());
  listAnswer = { requests: [], can_resolve: true };
  postAnswer = { success: true, request_id: 'req-1', guest_id: 'guest-1', status: 'erased' };
  mockHandler = (call) => {
    const answer = call.method === 'GET' ? listAnswer : postAnswer;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
});
afterEach(() => client.clear());

describe('ClientErasureRequestsBox (Clients list)', () => {
  it('is hidden when no client has asked', async () => {
    await render(<Wrapper><ClientErasureRequestsBox /></Wrapper>);
    await waitFor(() => expect(mockCalls).toHaveLength(1));
    expect(screen.queryByTestId('client-erasure-requests-box')).toBeNull();
  });

  it('heads the box with the count, each client and when they asked, and the answers for an admin', async () => {
    listAnswer = { requests: [request(1), request(2)], can_resolve: true };
    const onOpen = jest.fn();
    await render(<Wrapper><ClientErasureRequestsBox onOpenClient={onOpen} /></Wrapper>);
    expect(await screen.findByText('2 clients have asked for their details to be deleted')).toBeTruthy();
    expect(screen.getAllByText('Asked on 1 December 2026')).toHaveLength(2);
    expect(screen.getByTestId('erasure-erase-req-1')).toBeTruthy();
    expect(screen.getByTestId('erasure-keep-req-2')).toBeTruthy();
    expect(screen.queryByTestId('erasure-admin-only')).toBeNull();
    await fireEvent.press(screen.getByText('Client 2'));
    expect(onOpen).toHaveBeenCalledWith('guest-2');
  });

  it('says "1 client has asked" for one, and tells a non-admin that an admin can answer', async () => {
    listAnswer = { requests: [request(1)], can_resolve: false };
    await render(<Wrapper><ClientErasureRequestsBox /></Wrapper>);
    expect(await screen.findByText('1 client has asked for their details to be deleted')).toBeTruthy();
    expect(screen.getByText('An admin can erase this client or keep their records.')).toBeTruthy();
    expect(screen.queryByTestId('erasure-erase-req-1')).toBeNull();
    expect(screen.queryByTestId('erasure-keep-req-1')).toBeNull();
  });

  it('lists three, then "Show all N"', async () => {
    listAnswer = { requests: [1, 2, 3, 4].map(request), can_resolve: true };
    await render(<Wrapper><ClientErasureRequestsBox /></Wrapper>);
    await screen.findByText('Client 3');
    expect(screen.queryByText('Client 4')).toBeNull();
    await fireEvent.press(screen.getByText('Show all 4'));
    expect(screen.getByText('Client 4')).toBeTruthy();
  });
});

describe('ClientErasureRequestStrip (client screen)', () => {
  it("asks for the client's own request and shows nothing when there is none", async () => {
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    await waitFor(() => expect(mockCalls).toHaveLength(1));
    expect(mockCalls[0]!.path).toBe('/api/venue/client-erasure-requests?guest_id=guest-1');
    expect(screen.queryByTestId('client-erasure-request-strip')).toBeNull();
  });

  it('shows the strip with the answers for an admin', async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    expect(await screen.findByText('This client has asked for their details to be deleted')).toBeTruthy();
    expect(screen.getByText(/^Asked on 1 December 2026\. They deleted their ResNeo account\./)).toBeTruthy();
    expect(screen.getByTestId('erasure-erase-req-1')).toBeTruthy();
  });

  it('shows the strip without the answers for anyone else', async () => {
    listAnswer = { requests: [request(1)], can_resolve: false };
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    await screen.findByText('This client has asked for their details to be deleted');
    expect(screen.getByTestId('erasure-admin-only')).toBeTruthy();
    expect(screen.queryByTestId('erasure-erase-req-1')).toBeNull();
  });

  it('Erase this client asks first, saying it cannot be undone, then erases and leaves the screen', async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    const onErased = jest.fn();
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" onErased={onErased} /></Wrapper>);
    await fireEvent.press(await screen.findByTestId('erasure-erase-req-1'));
    // Asked first: nothing sent yet.
    expect(posts()).toHaveLength(0);
    expect(screen.getByText('Erase this client?')).toBeTruthy();
    expect(screen.getByText(/This erases everything you hold about Client 1/)).toBeTruthy();
    expect(screen.getByText(/This cannot be undone\.$/)).toBeTruthy();
    // The sheet's confirm carries the same label as the button that opened it.
    const confirms = screen.getAllByText('Erase this client');
    await fireEvent.press(confirms[confirms.length - 1]!);
    await waitFor(() => expect(onErased).toHaveBeenCalled());
    expect(posts()).toEqual([{ path: '/api/venue/client-erasure-requests/req-1/erase', method: 'POST', body: {} }]);
    expect(mockToast.success).toHaveBeenCalledWith('Client 1 has been erased.');
  });

  it('Cancel on the erase question sends nothing', async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    await fireEvent.press(await screen.findByTestId('erasure-erase-req-1'));
    await fireEvent.press(screen.getByText('Cancel'));
    expect(screen.queryByText('Erase this client?')).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("a refused erase shows the server's sentence and keeps the client", async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    const refusal = 'Client 1 still has account credit with you. Refund or use it first, then erase.';
    postAnswer = new ApiError(refusal, 409, { error: refusal, code: 'erase_blocked' });
    const onErased = jest.fn();
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" onErased={onErased} /></Wrapper>);
    await fireEvent.press(await screen.findByTestId('erasure-erase-req-1'));
    const confirms = screen.getAllByText('Erase this client');
    await fireEvent.press(confirms[confirms.length - 1]!);
    expect(await screen.findByTestId('erasure-notice-req-1')).toHaveTextContent(refusal);
    expect(onErased).not.toHaveBeenCalled();
    expect(mockToast.success).not.toHaveBeenCalled();
  });

  it('Keep their records needs a reason, then sends it', async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    postAnswer = { success: true, request_id: 'req-1', guest_id: 'guest-1', status: 'kept' };
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    await fireEvent.press(await screen.findByTestId('erasure-keep-req-1'));
    expect(screen.getByText('Keep their records?')).toBeTruthy();
    expect(screen.getByText(/You keep what you hold about Client 1\. Say briefly why/)).toBeTruthy();

    // No reason, or only spaces: the confirm is off and nothing is sent.
    const confirm = screen.getByTestId('erasure-keep-confirm');
    expect(confirm).toBeDisabled();
    await fireEvent.press(confirm);
    await fireEvent.changeText(screen.getByTestId('erasure-keep-reason'), '   ');
    expect(screen.getByTestId('erasure-keep-confirm')).toBeDisabled();
    expect(posts()).toHaveLength(0);

    await fireEvent.changeText(screen.getByTestId('erasure-keep-reason'), ' Treatment records we must keep ');
    expect(screen.getByTestId('erasure-keep-confirm')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('erasure-keep-confirm'));
    await waitFor(() =>
      expect(posts()).toEqual([
        {
          path: '/api/venue/client-erasure-requests/req-1/keep',
          method: 'POST',
          body: { note: 'Treatment records we must keep' },
        },
      ]),
    );
    expect(mockToast.success).toHaveBeenCalledWith("You are keeping Client 1's records.");
  });

  it('someone else answered first: the sentence shows, also as a toast, as the strip goes', async () => {
    listAnswer = { requests: [request(1)], can_resolve: true };
    const refusal = 'Someone on your team has already answered this request, so nothing has changed. Refresh to see it.';
    postAnswer = new ApiError(refusal, 409, { error: refusal, code: 'already_answered' });
    await render(<Wrapper><ClientErasureRequestStrip guestId="guest-1" /></Wrapper>);
    await fireEvent.press(await screen.findByTestId('erasure-erase-req-1'));
    const confirms = screen.getAllByText('Erase this client');
    await fireEvent.press(confirms[confirms.length - 1]!);
    await waitFor(() => expect(mockToast.info).toHaveBeenCalledWith(refusal));
  });
});
