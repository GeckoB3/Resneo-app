/**
 * Web R1122-CS1: while the business's Stripe account cannot take charges, the owner is told which
 * paid offerings clients cannot book online. The app shows the web's words to admins on Today.
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React, { type ReactNode } from 'react';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
let mockRole = 'admin';
jest.mock('@/lib/queries/useStaffMe', () => ({ useStaffMe: () => ({ data: { staff: { role: mockRole } } }) }));
let mockBody: unknown = null;
const mockPaths: string[] = [];
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string) => {
    mockPaths.push(path);
    return Promise.resolve(mockBody);
  },
}));

import { ChargesOffWarningHomeCard } from './ChargesOffWarningHomeCard';
import { __resetDismissedNoticesForTests } from '@/lib/today/dismissed-notices';

const MESSAGE =
  'Your Stripe account cannot take payments yet, so clients cannot book these online: Colour and Yoga (class). Finish setting up Stripe in Settings, then Payments, and they will show on your booking page again. You can still book them for clients yourself.';

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  __resetDismissedNoticesForTests();
  mockRole = 'admin';
  mockPaths.length = 0;
  mockPush.mockReset();
});

describe('ChargesOffWarningHomeCard (web R1122-CS1)', () => {
  it("shows an admin the web's words and opens the screen about Stripe", async () => {
    mockBody = {
      warning: { services: ['Colour'], classes: ['Yoga'], events: [] },
      title: 'Clients cannot pay online yet',
      message: MESSAGE,
    };
    await render(wrap(<ChargesOffWarningHomeCard />));
    await waitFor(() => expect(screen.getByText('Clients cannot pay online yet')).toBeTruthy());
    expect(screen.getByText(MESSAGE)).toBeTruthy();
    fireEvent.press(screen.getByText('Go to Payments'));
    expect(mockPush).toHaveBeenCalledWith('/manage/payments');
  });

  it('shows nothing when nothing is affected', async () => {
    mockBody = { warning: null, title: null, message: null };
    await render(wrap(<ChargesOffWarningHomeCard />));
    await waitFor(() => expect(mockPaths).toContain('/api/venue/charges-off-warning'));
    expect(screen.queryByText('Go to Payments')).toBeNull();
  });

  it('never asks for a team member who is not an admin', async () => {
    mockRole = 'staff';
    mockBody = { warning: { services: ['Colour'], classes: [], events: [] }, title: 'T', message: 'M' };
    await render(wrap(<ChargesOffWarningHomeCard />));
    expect(mockPaths).toHaveLength(0);
    expect(screen.queryByText('Go to Payments')).toBeNull();
  });

  it('Dismiss hides the warning and changes nothing else (owner, 3 Dec 2026)', async () => {
    mockBody = { warning: { services: ['Colour'], classes: [], events: [] }, title: 'Clients cannot pay online yet', message: MESSAGE };
    await render(wrap(<ChargesOffWarningHomeCard />));
    await waitFor(() => expect(screen.getByText('Clients cannot pay online yet')).toBeTruthy());
    const reads = mockPaths.length;
    fireEvent.press(screen.getByLabelText('Dismiss: the payments warning'));
    await waitFor(() => expect(screen.queryByText('Clients cannot pay online yet')).toBeNull());
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockPaths).toHaveLength(reads);
  });
});
