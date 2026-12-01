/**
 * Erasure requests (web PLAT-30): the list read (the business's, or one client's), "Erase this
 * client" and "Keep their records", and what each answer reads again: the requests, the client list
 * and the client's record after an answer; only the requests after a 409 (someone else answered).
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { type ReactNode } from 'react';

import { ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queries/keys';

jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));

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

import {
  useClientErasureRequests,
  useEraseClientForRequest,
  useKeepClientRecords,
} from '@/lib/queries/useClientErasureRequests';

const REQUEST = {
  id: 'req-1',
  guest_id: 'guest-1',
  client_name: 'Ava Brown',
  requested_at: '2026-12-01T09:00:00Z',
  reason: 'account_deleted',
};

let client: QueryClient;
function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Seeds the client list, the client's record and the requests, to see which an answer invalidates. */
function seed() {
  const list = queryKeys.guests.list('token-A', { q: '' });
  const detail = queryKeys.guests.detail('token-A', 'guest-1');
  const requests = queryKeys.guests.erasureRequests('token-A', null);
  const other = queryKeys.feesToCharge.list('token-A');
  for (const key of [list, detail, requests, other]) client.setQueryData(key, { seeded: true });
  const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated === true;
  return { list, detail, requests, other, stale };
}

beforeEach(() => {
  mockCalls.length = 0;
  mockHandler = () => ({ requests: [REQUEST], can_resolve: true });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
});
afterEach(() => client.clear());

describe('useClientErasureRequests', () => {
  it("reads the business's open requests and whether this person may answer", async () => {
    const { result } = await renderHook(() => useClientErasureRequests(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(mockCalls).toEqual([{ path: '/api/venue/client-erasure-requests', method: 'GET', body: undefined }]);
    expect(result.current.data).toEqual({ requests: [REQUEST], canResolve: true });
  });

  it("reads one client's request with guest_id", async () => {
    mockHandler = () => ({ requests: [], can_resolve: false });
    const { result } = await renderHook(() => useClientErasureRequests('guest-1'), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(mockCalls[0]!.path).toBe('/api/venue/client-erasure-requests?guest_id=guest-1');
    expect(result.current.data).toEqual({ requests: [], canResolve: false });
  });

  it('is null when the requests cannot be read (an older server), so nothing shows', async () => {
    mockHandler = () => {
      throw new ApiError('Not found', 404);
    };
    const { result } = await renderHook(() => useClientErasureRequests(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('asks nothing while disabled (the Today card for a non-admin)', async () => {
    await renderHook(() => useClientErasureRequests(null, { enabled: false }), { wrapper: Wrapper });
    expect(mockCalls).toHaveLength(0);
  });
});

describe('answering a request', () => {
  it('Erase this client posts to the erase route and reads the list, the record and the requests again', async () => {
    const keys = seed();
    mockHandler = () => ({ success: true, request_id: 'req-1', guest_id: 'guest-1', status: 'erased' });
    const { result } = await renderHook(() => useEraseClientForRequest(), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync('req-1');
    });
    expect(mockCalls).toEqual([
      { path: '/api/venue/client-erasure-requests/req-1/erase', method: 'POST', body: {} },
    ]);
    expect(keys.stale(keys.list)).toBe(true);
    expect(keys.stale(keys.detail)).toBe(true);
    expect(keys.stale(keys.requests)).toBe(true);
    expect(keys.stale(keys.other)).toBe(false);
  });

  it('Keep their records posts the reason, trimmed, and reads the same again', async () => {
    const keys = seed();
    mockHandler = () => ({ success: true, request_id: 'req-1', guest_id: 'guest-1', status: 'kept' });
    const { result } = await renderHook(() => useKeepClientRecords(), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({ requestId: 'req-1', note: '  Treatment records we must keep  ' });
    });
    expect(mockCalls).toEqual([
      {
        path: '/api/venue/client-erasure-requests/req-1/keep',
        method: 'POST',
        body: { note: 'Treatment records we must keep' },
      },
    ]);
    expect(keys.stale(keys.requests)).toBe(true);
    expect(keys.stale(keys.list)).toBe(true);
  });

  it('an already answered request (409) reads the requests again, not the client', async () => {
    const keys = seed();
    const refusal = 'Someone on your team has already answered this request, so nothing has changed. Refresh to see it.';
    mockHandler = () => {
      throw new ApiError(refusal, 409, { error: refusal, code: 'already_answered' });
    };
    const { result } = await renderHook(() => useEraseClientForRequest(), { wrapper: Wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync('req-1')).rejects.toThrow(refusal);
    });
    expect(keys.stale(keys.requests)).toBe(true);
    expect(keys.stale(keys.detail)).toBe(false);
  });

  it('a refused erase (account credit) changes nothing and carries the server sentence', async () => {
    const keys = seed();
    const refusal = 'Ava Brown still has account credit with you. Refund or use it first, then erase.';
    mockHandler = () => {
      throw new ApiError(refusal, 409, { error: refusal, code: 'erase_blocked' });
    };
    const { result } = await renderHook(() => useEraseClientForRequest(), { wrapper: Wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync('req-1')).rejects.toThrow(refusal);
    });
    expect(keys.stale(keys.list)).toBe(false);
    expect(keys.stale(keys.detail)).toBe(false);
  });
});
