/**
 * Characterisation of the service form's save paths (codebase health plan 5.5, services): every
 * request a save sends is pinned whole, so the form state, its seeding and the save body can move
 * out of the screen without changing a byte on the wire. Covers a new service, an edit, a
 * collective page service (edit and new), options, processing time, a custom schedule, a staff
 * member's edit, and the validation that stops a save.
 *
 * The screen's own hooks run against a fake `apiFetch`, as in services.collective.test.tsx and
 * services.card-hold-percent.test.tsx. jest hoists mock factories above imports, so every
 * closed-over variable is prefixed `mock*`.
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

/** Every request the screen sent other than a read. */
const writes = () => mockCalls.filter((c) => c.method !== 'GET');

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

describe('a new service', () => {
  it('sends the create with the defaults and every calendar ticked', async () => {
    await openNewForm();
    expect(screen.getByRole('button', { name: 'Create service' })).toBeTruthy();
    await type('Name', '  Gents cut ');
    await type('Price (£)', '25');
    await press(screen.getByRole('button', { name: 'Create service' }));
    expect(writes()).toMatchSnapshot();
  });

  it('sends a card hold fee and a changed duration', async () => {
    await openNewForm();
    await type('Name', 'Colour');
    await type('Duration (mins)', '45');
    await type('Buffer (mins)', '5');
    await type('Price (£)', '60');
    await press(screen.getByRole('radio', { name: /^Card hold/ }));
    await type('No-show fee (£)', '15');
    await press(screen.getByRole('button', { name: 'Create service' }));
    expect(writes()).toMatchSnapshot();
  });

  it('sends nothing and says why when a rule is broken', async () => {
    await openNewForm();
    await press(screen.getByRole('button', { name: 'Create service' }));
    expect(screen.getByText('Name is required.')).toBeTruthy();
    await type('Name', 'Trim');
    await type('Duration (mins)', '3');
    await press(screen.getByRole('button', { name: 'Create service' }));
    expect(screen.getByText('Duration must be 5–480 minutes.')).toBeTruthy();
    expect(writes()).toEqual([]);
  });
});

describe('an edit', () => {
  it('sends the form as it read the service when nothing changed', async () => {
    await openTheForm();
    expect(screen.getByText('Edit service')).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });

  it('sends what changed: name, price, payment, calendars and switched off', async () => {
    await openTheForm();
    await type('Name', 'Balayage and tone');
    await type('Price (£)', '');
    await press(screen.getByRole('radio', { name: /^No online payment/ }));
    await press(screen.getByRole('checkbox', { name: 'Ben' }));
    await act(async () => {
      fireEvent(screen.getByLabelText('Active (visible to clients)'), 'valueChange', false);
    });
    await act(async () => {
      fireEvent(screen.getByLabelText('Staff bookings only'), 'valueChange', true);
    });
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });

  it("sends a staff member's edit without the admin-only fields", async () => {
    mockVenue = { ...mockVenue, current_user_role: 'staff' };
    mockStaffCalendarIds = ['cal-a'];
    // A staff member edits only a service they created.
    respondWith([service({ created_by_staff_id: 'st-1' })]);
    await openTheForm();
    await type('Description (optional)', '');
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });
});

describe('options', () => {
  const withOption = () =>
    service({
      duration_minutes: 90,
      price_pence: 6000,
      variants: [
        {
          id: 'var-1',
          name: 'Short hair',
          description: null,
          duration_minutes: 90,
          buffer_minutes: 5,
          price_pence: 6000,
          deposit_pence: 1000,
          sort_order: 0,
          is_active: true,
          processing_time_blocks: [{ id: 'pb-v', start_minute: 30, duration_minutes: 20 }],
        },
        {
          id: 'var-2',
          name: 'Long hair',
          description: 'Past the shoulders',
          duration_minutes: 150,
          buffer_minutes: 5,
          price_pence: 11000,
          deposit_pence: 2000,
          sort_order: 1,
          is_active: true,
        },
      ],
    });

  it('sends every option, and the service takes its length and price from the first', async () => {
    respondWith([withOption()]);
    await openTheForm();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });

  it('sends an option added in the form', async () => {
    await openTheForm();
    await press(screen.getByText('Service options'));
    await press(screen.getByRole('button', { name: 'Add option' }));
    // A new option needs a name before the save goes.
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toEqual([]);
    await act(async () => {
      fireEvent.changeText(screen.getAllByLabelText('Name').at(-1)!, 'Express');
    });
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });
});

describe('processing time', () => {
  const withProcessing = () =>
    service({
      processing_time_blocks: [
        { id: 'pb-1', start_minute: 30, duration_minutes: 30 },
        { id: 'pb-2', start_minute: 90, duration_minutes: 30 },
      ],
    });

  it('leaves the periods out of an untouched save', async () => {
    respondWith([withProcessing()]);
    await openTheForm();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    const body = writes()[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('processing_time_blocks');
  });

  it('sends the periods re-fitted when the length changes', async () => {
    respondWith([withProcessing()]);
    await openTheForm();
    await type('Duration (mins)', '150');
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });
});

describe('custom schedule', () => {
  const withSchedule = () =>
    service({
      custom_availability_enabled: true,
      custom_working_hours: {
        version: 2,
        rules: [{ id: 'r1', kind: 'weekly', windows: { '1': [{ start: '09:00', end: '13:00' }] } }],
      },
    });

  it('leaves the schedule out of an untouched save', async () => {
    respondWith([withSchedule()]);
    await openTheForm();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    const body = writes()[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('custom_availability_enabled');
    expect(body).not.toHaveProperty('custom_working_hours');
  });

  it('sends it switched off', async () => {
    respondWith([withSchedule()]);
    await openTheForm();
    await press(screen.getByText('Custom availability'));
    // The editor's own switch is the only one on the form without a label.
    const enabled = screen
      .getAllByRole('switch')
      .filter((node) => node.props.value === true && !node.props.accessibilityLabel)
      .at(-1);
    await act(async () => {
      fireEvent(enabled!, 'valueChange', false);
    });
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });
});

describe('a collective page service', () => {
  const values = { custom_price_pence: null, custom_duration_minutes: null, custom_buffer_minutes: null, custom_deposit_pence: null };
  const sync = { venues: 2, applied: 2, pending: [], failed: [] };
  const collectiveBlock = {
    role: 'master',
    venue_role: 'host',
    collective_id: 'col-1',
    collective_name: 'Northside',
    host_venue_name: 'Bright Cuts',
    item_id: 'item-1',
    locked_fields: [],
    delegated_fields: [],
    status: 'up_to_date',
    status_reason: null,
    last_applied_at: null,
    hidden_reasons: [],
  };
  const collectiveCalendars = [
    {
      venue_id: 'v-1',
      venue_name: 'Bright Cuts',
      is_host: true,
      sync,
      calendars: [
        { id: 'cal-a', name: 'Amy', is_active: true, assigned: [{ item_id: 'item-1', service_id: 's1', values, last_changed: null }] },
        { id: 'cal-b', name: 'Ben', is_active: true, assigned: [] },
      ],
    },
    {
      venue_id: 'v-member',
      venue_name: 'Light 3',
      is_host: false,
      sync,
      calendars: [
        { id: 'cal-m', name: 'Mo', is_active: true, assigned: [{ item_id: 'item-1', service_id: 'replica-1', values, last_changed: null }] },
        { id: 'cal-n', name: 'Nia', is_active: true, assigned: [] },
      ],
    },
  ];

  beforeEach(() => {
    respondWith([service({ collective: collectiveBlock })], { collective_calendars: collectiveCalendars });
  });

  it("sends the host's edit with the calendars diff at every business", async () => {
    await openTheForm();
    await act(async () => {
      fireEvent(screen.getByLabelText('Nia at Light 3'), 'valueChange', true);
    });
    await type('Price (£)', '95');
    await press(screen.getByRole('button', { name: 'Save changes' }));
    expect(writes()).toMatchSnapshot();
  });

  it('creates a new service and offers it on the page with the calendars ticked elsewhere', async () => {
    await openNewForm();
    await type('Name', 'Fringe trim');
    await type('Price (£)', '8');
    await act(async () => {
      fireEvent(screen.getByLabelText('Mo at Light 3'), 'valueChange', true);
    });
    await press(screen.getByRole('button', { name: 'Create service' }));
    expect(writes()).toMatchSnapshot();
  });
});
