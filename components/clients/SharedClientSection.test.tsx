/**
 * A shared client's screen (web plan §1A.2 step 5, mockup board 5): "Also a client of", Across the
 * collective, and "Not the same person" on the venue's own record.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View: MockView } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(MockView, null, children) : null,
  };
});
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn(), show: jest.fn(), dismiss: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockShared: Record<string, unknown> = {};
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, options: { method?: string; body?: string } = {}) => {
    const method = options.method ?? 'GET';
    mockCalls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined });
    return Promise.resolve(method === 'POST' ? { ok: true } : mockShared);
  },
}));

import { clientSharingCopy } from '@/lib/collective-area/client-sharing-copy';
import { formatNextBookingSummary } from '@/lib/guests/contact-formatting';
import {
  AcrossTheCollectiveCard,
  importedHistoryText,
  nextVisitAcross,
  SharedClientLine,
  sharedClientLine,
  SharedUpcomingCard,
  upcomingDetail,
} from './SharedClientSection';

async function renderBoth() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <SharedClientLine guestId="g1" />
        <AcrossTheCollectiveCard guestId="g1" />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  mockCalls.length = 0;
  Object.values(mockToast).forEach((f) => f.mockReset());
  mockShared = {
    alsoAt: [{ venueId: 'l16', name: 'Light 16' }],
    across: [
      { venueId: 'l16', name: 'Light 16', visits: 5, lastVisit: '2026-11-03', noShows: 1, services: ['Cut & Finish'] },
    ],
    sharedUntil: null,
    canSeparate: true,
  };
});

describe('a shared client on the app', () => {
  it('says where else they are a client, and what happened there', async () => {
    await renderBoth();
    expect(screen.getByText('Also a client of Light 16')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText(clientSharingCopy('cs.contact.across')));
    });
    // The last visit carries its year, as on the web.
    expect(screen.getByText('5 visits · Last visit 3 Nov 2026 · 1 no-show')).toBeTruthy();
    expect(screen.getByText('Had: Cut & Finish')).toBeTruthy();
  });

  it('asks before separating, then separates', async () => {
    await renderBoth();
    await act(async () => {
      fireEvent.press(screen.getByText(clientSharingCopy('cs.contact.across')));
    });
    await act(async () => {
      fireEvent.press(screen.getAllByText(clientSharingCopy('cs.contact.different'))[0]!);
    });
    expect(mockCalls.some((c) => c.method === 'POST')).toBe(false);
    // The action reads "Unlink", and the sheet says what it does.
    expect(clientSharingCopy('cs.contact.different')).toBe('Unlink');
    expect(screen.getByText(clientSharingCopy('cs.contact.differentHelp', { venues: 'Light 16' }))).toBeTruthy();
    const confirm = screen.getAllByText(clientSharingCopy('cs.contact.different'));
    await act(async () => {
      fireEvent.press(confirm[confirm.length - 1]!);
    });
    expect(mockCalls.find((c) => c.method === 'POST')).toEqual({
      path: '/api/venue/guests/g1/shared',
      method: 'POST',
      body: { action: 'separate' },
    });
    expect(mockToast.success).toHaveBeenCalledWith(clientSharingCopy('cs.contact.separated'));
  });

  it('reads a copy kept after sharing ended', () => {
    expect(
      sharedClientLine({
        alsoAt: [],
        across: [],
        sharedUntil: { collectiveName: 'Northside', date: '2026-11-14' },
        canSeparate: false,
      }),
    ).toBe('Shared while in Northside until 14 Nov 2026');
  });

  it('says where else they are a client before any copy kept from an earlier collective', () => {
    expect(
      sharedClientLine({
        alsoAt: [{ venueId: 'l16', name: 'Light 16' }],
        across: [],
        sharedUntil: { collectiveName: 'Old Collective', date: '2025-11-12' },
        canSeparate: false,
      }),
    ).toBe('Also a client of Light 16');
  });
});

// ---------------------------------------------------------------------------------------------
// Collective visits plan (web Docs/collective-visits-and-upcoming-plan.md §3.5, §4.1)
// ---------------------------------------------------------------------------------------------

const mockSteph = {
  bookingId: 'b-feb',
  groupBookingId: null,
  venueId: 'steph',
  venueName: 'Beauty By Steph',
  date: '2027-02-17',
  time: '16:00',
  endTime: '17:00',
  services: ['Gel Polish - Pedicure'],
  calendarName: 'Steph',
  status: 'Booked',
  cardState: 'waiting' as const,
  canOpen: true,
  linkAct: 'create_edit_cancel' as const,
};

async function renderUpcoming(onOpen: jest.Mock) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <SharedUpcomingCard guestId="g1" today="2026-12-10" onOpen={onOpen} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('upcoming at other businesses, and imported history', () => {
  it('lists the visit with its business, who with and card state, and opens it', async () => {
    mockShared = { ...mockShared, upcoming: [mockSteph], upcomingMore: 2 };
    const onOpen = jest.fn();
    await renderUpcoming(onOpen);
    expect(screen.getByText(clientSharingCopy('cs.contact.upcoming'))).toBeTruthy();
    expect(screen.getByText('Beauty By Steph · with Steph · Waiting for card')).toBeTruthy();
    expect(screen.getByText('And 2 more at other businesses')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText(/Gel Polish - Pedicure/));
    });
    expect(onOpen).toHaveBeenCalledWith(mockSteph);
  });

  it('draws nothing from an older server', async () => {
    await renderUpcoming(jest.fn());
    expect(screen.queryByTestId('shared-upcoming')).toBeNull();
  });

  it('adds imported history once to Across the collective', async () => {
    mockShared = { ...mockShared, importedHistory: { visits: 2, sources: 1 } };
    await renderBoth();
    await act(async () => {
      fireEvent.press(screen.getByText(clientSharingCopy('cs.contact.across')));
    });
    expect(screen.getByTestId('shared-imported-history')).toHaveTextContent('Before ResNeo: 2 visits, imported');
    expect(importedHistoryText({ visits: 5, sources: 2 })).toBe('Before ResNeo: 5 visits, from 2 imported lists');
  });

  it('reads Next visit across the collective, naming the business', () => {
    const when = formatNextBookingSummary('2027-02-17', '16:00', '2026-12-10');
    expect(nextVisitAcross({ date: '2027-03-01', time: '10:00:00' }, [mockSteph], '2026-12-10')).toBe(
      `${when} at Beauty By Steph`,
    );
    expect(nextVisitAcross({ date: '2027-02-01', time: '09:00:00' }, [mockSteph], '2026-12-10')).toBe(
      formatNextBookingSummary('2027-02-01', '09:00:00', '2026-12-10'),
    );
    expect(nextVisitAcross({ date: null, time: null }, undefined, '2026-12-10')).toBeNull();
    expect(upcomingDetail({ ...mockSteph, calendarName: null, cardState: null })).toBe('Beauty By Steph');
  });
});
