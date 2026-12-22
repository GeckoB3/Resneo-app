/**
 * A half-finished service is never lost to a stray tap (UX audit AS-3, RE-9): with the real sheet,
 * closing the form asks first when something was typed, and closes at once when nothing was.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
// Set up with AI is not opened here, and its image painter needs a native web view.
jest.mock('@/components/services-setup/ServicesSetupSheet', () => ({ ServicesSetupSheet: () => null }));
jest.mock('@/providers/AppLockProvider', () => ({ AppLockCover: () => null }));
jest.mock('@/providers/ToastHost', () => ({ SheetToastHost: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const RN = require('react-native');
  const builder: Record<string, () => unknown> = {};
  for (const m of ['activeOffsetY', 'failOffsetY', 'onChange', 'onEnd']) builder[m] = () => builder;
  return {
    ScrollView: RN.ScrollView,
    Gesture: { Pan: () => builder },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: (props: object) => React.createElement(RN.View, props),
  };
});
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), isBackendConfigured: () => true }));
jest.mock('@/lib/queries/useAccessToken', () => ({ useAccessToken: () => 'token-A' }));
jest.mock('@/lib/haptics', () => ({
  hapticSuccess: jest.fn(),
  hapticWarning: jest.fn(),
  hapticTap: jest.fn(),
  hapticSelect: jest.fn(),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: mockVenue, isLoading: false, refetch: jest.fn() }),
}));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));

type Call = { path: string; method: string; body: unknown };
const mockCalls: Call[] = [];
let mockServicesResponse: unknown = null;
let mockStaffCalendarIds: string[] = [];
let mockVenue: Record<string, unknown> = {};
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  apiFetch: (path: string, options: { method?: string; body?: string } = {}) => {
    const method = options.method ?? 'GET';
    mockCalls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined });
    if (method === 'GET' && path === '/api/venue/appointment-services') return Promise.resolve(mockServicesResponse);
    if (method === 'GET' && path.startsWith('/api/venue/practitioners')) {
      return Promise.resolve({
        practitioners: [
          { id: 'cal-a', name: 'Amy', is_active: true, sort_order: 0 },
          { id: 'cal-b', name: 'Ben', is_active: true, sort_order: 1 },
        ],
      });
    }
    if (method === 'GET' && path.startsWith('/api/venue/addon-groups')) {
      return Promise.resolve({ groups: [], addons_by_group: {}, service_links: [] });
    }
    if (method === 'GET' && path === '/api/venue/staff/me') {
      return Promise.resolve({ staff: { id: 'st-1', linked_calendar_ids: mockStaffCalendarIds } });
    }
    if (method === 'GET') return Promise.resolve(null);
    if (method === 'POST' && path === '/api/venue/appointment-services') {
      return Promise.resolve({ service: { id: 's-new' } });
    }
    if (method === 'POST' && path.endsWith('/offerings')) {
      return Promise.resolve({ item_id: 'item-new', host_calendar_count: 1, links: [] });
    }
    return Promise.resolve({ ok: true });
  },
}));

import ServicesScreen from './services';

function service(over: Record<string, unknown> = {}) {
  return {
    id: 's1',
    name: 'Balayage',
    description: 'Hand-painted colour',
    updated_at: '2026-11-20T10:00:00.000Z',
    duration_minutes: 120,
    buffer_minutes: 10,
    price_pence: 9000,
    deposit_pence: 2000,
    payment_requirement: 'deposit',
    colour: '#3B82F6',
    category_id: null,
    max_advance_booking_days: 60,
    min_booking_notice_hours: 2,
    cancellation_notice_hours: 24,
    allow_same_day_booking: true,
    is_active: true,
    is_bookable_online: true,
    staff_may_customize_price: true,
    location_type: 'business_venue',
    variants: [],
    addon_groups: [],
    ...over,
  };
}

function respondWith(services: ReturnType<typeof service>[], extra: Record<string, unknown> = {}) {
  mockServicesResponse = {
    services,
    practitioner_services: services.map((s) => ({ practitioner_id: 'cal-a', service_id: s.id })),
    categories: [],
    ...extra,
  };
}

async function renderTheScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <ServicesScreen />
      </QueryClientProvider>,
    );
  });
}

async function press(el: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(el);
  });
}

async function type(label: string, text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(label), text);
  });
}

async function openTheForm(name = 'Balayage') {
  await renderTheScreen();
  await press(await screen.findByText(name));
  await press(screen.getByRole('button', { name: 'Edit' }));
}

async function openNewForm() {
  await renderTheScreen();
  await screen.findByText('Balayage');
  await press(screen.getAllByRole('button', { name: 'New service' })[0]!);
}

beforeEach(() => {
  mockCalls.length = 0;
  mockStaffCalendarIds = [];
  mockVenue = {
    id: 'v-1',
    slug: 'bright',
    currency: 'GBP',
    current_user_role: 'admin',
    feature_flags: { resolved: {} },
  };
  respondWith([service()]);
});

const formIsOpen = () => screen.queryByLabelText('Name', { includeHiddenElements: true }) !== null;

describe('closing the service form', () => {
  it('keeps a half-typed new service when the dimmed area is tapped by mistake', async () => {
    await openNewForm();
    await type('Name', 'Lash lift');
    await press(screen.getByLabelText('Dismiss'));
    expect(screen.getByText('Discard this service?')).toBeTruthy();
    await press(screen.getByText('Keep editing'));
    expect(screen.getByLabelText('Name').props.value).toBe('Lash lift');
  });

  it('throws it away only once that is chosen', async () => {
    await openNewForm();
    await type('Name', 'Lash lift');
    await press(screen.getByRole('button', { name: 'Cancel' }));
    await press(screen.getByText('Discard service'));
    expect(formIsOpen()).toBe(false);
  });

  it('closes an untouched service at once', async () => {
    await openTheForm();
    await press(screen.getByLabelText('Dismiss'));
    expect(screen.queryByText('Keep editing')).toBeNull();
    expect(formIsOpen()).toBe(false);
  });

  it('closes without asking after the save', async () => {
    await openTheForm();
    await type('Name', 'Balayage and tone');
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.queryByText('Keep editing')).toBeNull();
    expect(formIsOpen()).toBe(false);
  });
});
