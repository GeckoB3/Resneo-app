/**
 * Check your services (web `ReferencesStepClient`, plan section 6): the files are read once, each
 * name is matched to a service, an option or an add-on, added as new or skipped, and Continue waits
 * until every service the appointments use has been checked.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
const mockPush = jest.fn();
const mockRouter = { push: mockPush, replace: jest.fn(), back: jest.fn() };
let mockFocus: (() => void) | null = null;
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ sessionId: 's1' }),
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
  },
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({
    venue: { current_user_role: 'admin', currency: 'EUR' },
    isLoading: false,
    terminology: { client: 'Client', booking: 'Appointment', staff: 'Staff' },
  }),
}));
jest.mock('@/components/ui/Sheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? React.createElement(View, null, children) : null,
  };
});

const mockApi = {
  getSession: jest.fn(),
  extractReferences: jest.fn(),
  aiMapReferences: jest.fn(),
  referenceCatalog: jest.fn(),
  referenceDefaults: jest.fn(),
  resolveReference: jest.fn(),
  bulkReferences: jest.fn(),
  servicesCheck: jest.fn(),
  confirmService: jest.fn(),
  confirmServices: jest.fn(),
  servicesFromList: jest.fn(),
  offerServiceOn: jest.fn(),
  recordCreatedService: jest.fn(),
  progress: jest.fn(),
};
jest.mock('@/lib/import/api', () => {
  const actual = jest.requireActual('@/lib/import/api');
  return { ...actual, useImportApi: () => mockApi };
});

import ReferencesStepScreen from '@/app/(app)/import/[sessionId]/references';
import { takeServiceFormRequest } from '@/lib/import/service-handoff';
import type { BookingReference, ServiceCheckCardData, ServicesCheck } from '@/lib/import/types';

const CUT = {
  id: 'cut',
  name: 'Cut & Finish',
  price_pence: 4500,
  duration_minutes: 45,
  options: [
    { id: 'short', name: 'Short hair', price_pence: 4500, duration_minutes: 45 },
    { id: 'long', name: 'Long hair', price_pence: 6500, duration_minutes: 75 },
  ],
  addons: [{ id: 'fringe', name: 'Fringe Trim', price_pence: 800, minutes: 10 }],
};
const name = (over: Partial<BookingReference>): BookingReference => ({ id: 'r1', reference_type: 'service', raw_value: 'Root Tint', booking_count: 4, is_resolved: false, ...over });
const decided = (over: Partial<BookingReference> = {}) =>
  name({ is_resolved: true, resolution_action: 'map', resolved_entity_id: 'tint', resolved_entity_type: 'service_item', booking_count: 33, ...over });
const card = (over: Partial<ServiceCheckCardData> = {}): ServiceCheckCardData => ({
  service_id: 'tint',
  name: 'Root Tint',
  checked: false,
  changed: false,
  can_check: true,
  fingerprint: 'f1',
  setup: [{ label: 'Length', value: '45 minutes' }, { label: 'Price', value: '€60.00' }],
  file: [{ label: 'Called', value: 'Root Tint' }],
  flags: [],
  names: [{ reference_id: 'r1', name: 'Root Tint', count: 33, option_id: null, addon_names: [] }],
  options: [],
  ...over,
});
const check = (over: Partial<ServicesCheck> = {}): ServicesCheck => ({
  applies: true,
  services: [card()],
  addons: [],
  unnamed: [],
  unmatched: 0,
  checked: 0,
  total: 1,
  summary: '0 of 1 service checked',
  ready: false,
  ...over,
});

let mockRefs: BookingReference[] = [];
let mockCheck: ServicesCheck = check();

async function press(el: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(el);
  });
}
const open = () => render(<ReferencesStepScreen />);
const named = (label: string) => screen.getByRole('button', { name: label });

beforeEach(() => {
  jest.clearAllMocks();
  takeServiceFormRequest();
  mockRefs = [
    name({ id: 'r1', raw_value: 'Ladies Cut Long', booking_count: 7, ai_suggested_entity_id: 'cut', ai_suggested_entity_type: 'service_item', ai_suggested_variant_id: 'long', ai_confidence: 'high' }),
    name({ id: 'r2', raw_value: 'Fringe trim', booking_count: 2 }),
    name({ id: 'r3', reference_type: 'staff', raw_value: 'Emma', booking_count: 6, is_resolved: true, resolution_action: 'map', resolved_entity_id: 'cal-1', resolved_entity_type: 'unified_calendar' }),
  ];
  mockCheck = check({ unmatched: 2 });
  mockApi.extractReferences.mockResolvedValue({ ok: true, mode: 'ready' });
  mockApi.getSession.mockImplementation(async () => ({
    session: { id: 's1', status: 'mapping', references_resolved: mockRefs.every((r) => r.is_resolved) },
    files: [{ id: 'f1', file_type: 'bookings' }],
    mappings: [],
    issues: [],
    booking_references: mockRefs,
  }));
  mockApi.aiMapReferences.mockResolvedValue({ ok: true });
  mockApi.servicesCheck.mockImplementation(async () => mockCheck);
  mockApi.progress.mockResolvedValue({ locked: false });
  mockApi.recordCreatedService.mockResolvedValue({ ok: true });
  mockApi.referenceCatalog.mockResolvedValue({
    bookingModel: 'unified_scheduling',
    serviceItems: [CUT, ...['tint', 'b', 'c'].map((id) => ({ id, name: `Service ${id}`, options: [], addons: [] }))],
    calendars: [{ id: 'cal-1', name: 'Emma B' }, { id: 'cal-2', name: 'Tom' }],
  });
  mockApi.referenceDefaults.mockResolvedValue({ suggestions: [{ reference_id: 'r2', suggested_duration_minutes: 15, suggested_price_pence: 800, staff_names: ['Emma'], sample_count: 2 }] });
  mockApi.bulkReferences.mockResolvedValue({ ok: true, created: 0, errors: [] });
  mockApi.resolveReference.mockImplementation(async (_s: string, id: string) => {
    mockRefs = mockRefs.map((r) => (r.id === id ? { ...r, is_resolved: true, resolution_action: 'map' } : r));
    return { ok: true };
  });
});

describe('matching names', () => {
  it('reads the files once, and shows no service until every name is matched', async () => {
    await open();
    expect(mockApi.extractReferences).toHaveBeenCalledTimes(1);
    expect(mockApi.aiMapReferences).toHaveBeenCalledTimes(1);
    expect(screen.getByText('2 names still to match')).toBeTruthy();
    expect(screen.getByText('7 appointments. Suggested: Cut & Finish, Long hair (sure)')).toBeTruthy();
    expect(screen.queryByText('Looks right')).toBeNull();
    await press(screen.getByText('Continue'));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('matches one to an option and the add-ons it includes, in one sheet', async () => {
    await open();
    await press(named('Match Ladies Cut Long'));
    expect(named('Long hair, 75 min, €65.00').props.accessibilityState).toMatchObject({ selected: true });
    await press(screen.getByRole('checkbox', { name: 'Fringe Trim, €8.00' }));
    await press(named('Match'));
    expect(mockApi.resolveReference).toHaveBeenCalledWith('s1', 'r1', {
      resolution_action: 'map',
      resolved_entity_id: 'cut',
      resolved_entity_type: 'service_item',
      resolved_variant_id: 'long',
      resolved_addon_ids: ['fringe'],
    });
  });

  it('matches one with no suggestion to an add-on', async () => {
    await open();
    await press(named('Match Fringe trim'));
    await press(named('Fringe Trim (add-on)'));
    await press(named('Match'));
    expect(mockApi.resolveReference).toHaveBeenCalledWith('s1', 'r2', { resolution_action: 'map', resolved_entity_id: 'fringe', resolved_entity_type: 'service_addon' });
  });

  it('adds one as a new service with the suggested length and price, in the venue currency', async () => {
    await open();
    await press(named('Add as new service: Fringe trim'));
    expect(screen.getByText('Price (€)')).toBeTruthy();
    expect(screen.getByDisplayValue('15')).toBeTruthy();
    expect(screen.getByDisplayValue('8.00')).toBeTruthy();
    // Emma does it in the file, so her calendar is chosen to begin with. Tom is added.
    expect(named('✓ Emma B').props.accessibilityState).toMatchObject({ selected: true });
    await press(named('Tom'));
    await press(named('Add'));
    expect(mockApi.resolveReference).toHaveBeenCalledWith('s1', 'r2', {
      resolution_action: 'create',
      create_label: 'Fringe trim',
      create_duration_minutes: 15,
      create_price_pence: 800,
      create_calendar_ids: ['cal-1', 'cal-2'],
    });
  });

  it('adds one with the full service form, and logs it for Undo', async () => {
    await open();
    await press(named('Add as new service: Fringe trim'));
    await press(named('Use the full service form'));
    expect(mockPush).toHaveBeenCalledWith('/manage/services?for=import');
    const request = takeServiceFormRequest();
    expect(request).toMatchObject({ kind: 'create', name: 'Fringe trim', duration: '15', price: '8.00', calendarIds: ['cal-1'] });
    await act(async () => {
      if (request?.kind === 'create') request.onCreated('new-1');
    });
    expect(mockApi.resolveReference).toHaveBeenCalledWith('s1', 'r2', { resolution_action: 'map', resolved_entity_id: 'new-1', resolved_entity_type: 'service_item' });
    expect(mockApi.recordCreatedService).toHaveBeenCalledWith('s1', 'new-1');
  });

  it('opens on the staff while any are still to match', async () => {
    mockRefs = mockRefs.map((r) => (r.id === 'r3' ? { ...r, is_resolved: false, resolution_action: null, resolved_entity_id: null } : r));
    await open();
    expect(named('Staff: 1 to match').props.accessibilityState).toMatchObject({ selected: true });
    await press(named('Services: 2 to match'));
    await press(named('Add as new service: Fringe trim'));
    expect(screen.getByText(/Match them first to see their calendars here/)).toBeTruthy();
  });

  it('accepts the suggestions together, option and add-ons included', async () => {
    mockRefs = mockRefs.map((r) => (r.id === 'r2' ? { ...r, ai_suggested_entity_id: 'fringe', ai_suggested_entity_type: 'service_addon', ai_confidence: 'high' } : r));
    await open();
    await press(named('Accept 2 suggestions'));
    expect(mockApi.bulkReferences).toHaveBeenCalledWith('s1', [
      { reference_id: 'r1', action: 'map', accept_suggestion: true, resolved_entity_type: 'service_item' },
      { reference_id: 'r2', action: 'map', accept_suggestion: true, resolved_entity_type: 'service_addon' },
    ]);
  });

  it('offers to add every service for a venue with few, or set them up from the old booking page', async () => {
    mockRefs = ['A', 'B', 'C'].map((n, i) => name({ id: `n${i}`, raw_value: n }));
    mockApi.referenceCatalog.mockResolvedValue({ bookingModel: 'unified_scheduling', serviceItems: [], calendars: [] });
    mockApi.bulkReferences.mockResolvedValue({ ok: true, created: 3, errors: [] });
    await open();
    expect(screen.getByText('We found 3 new services in your appointments')).toBeTruthy();
    await press(named('Set up from my old booking page'));
    expect(mockPush).toHaveBeenCalledWith('/manage/services?setup=ai');
    // Back again: the files are read once more, against the services made since.
    await act(async () => mockFocus?.());
    expect(mockApi.extractReferences).toHaveBeenCalledTimes(2);
    await press(named('Add all 3 services'));
    await press(named('Add 3 services'));
    const [, ops] = mockApi.bulkReferences.mock.calls[0] as [string, Record<string, unknown>[]];
    expect(ops).toHaveLength(3);
    expect(ops[0]).toEqual({ reference_id: 'n0', action: 'create', create_label: 'A', create_duration_minutes: 60, create_price_pence: null, create_calendar_ids: [] });
    expect(screen.getByText('Added 3 services')).toBeTruthy();
  });

  it('sets services up from the service list: development, add-ons, and the services nobody booked', async () => {
    mockRefs = ['Root Tint', 'Gents Cut', 'Toner'].map((n, i) => name({ id: `n${i}`, raw_value: n }));
    mockApi.referenceCatalog.mockResolvedValue({ bookingModel: 'unified_scheduling', serviceItems: [], calendars: [{ id: 'cal-1', name: 'Rachel' }] });
    mockApi.referenceDefaults.mockResolvedValue({
      suggestions: [
        { reference_id: 'n0', suggested_duration_minutes: 45, suggested_price_pence: 6000, suggested_processing: { start_minute: 45, duration_minutes: 30 }, suggested_category: 'Colour', sample_count: 9 },
        { reference_id: 'n2', suggested_duration_minutes: 15, suggested_price_pence: 1500, addon_of: ['Root Tint'], sample_count: 4 },
      ],
      listed_only: [{ name: 'Perm', minutes: 120, development: 0, price_pence: 9000, category: 'Hair' }],
    });
    mockApi.bulkReferences.mockResolvedValue({ ok: true, created: 3, errors: [] });
    mockApi.servicesFromList.mockResolvedValue({ created: 1 });
    await open();
    await press(named('Add all 3 services'));
    expect(screen.getByText('In Colour. Then 30 minutes of development, from your service list.')).toBeTruthy();
    // One calendar: nothing to choose.
    expect(screen.queryByText('Offered by')).toBeNull();
    await press(named('Add 3 services and 1 add-on'));
    const [, ops] = mockApi.bulkReferences.mock.calls[0] as [string, Record<string, unknown>[]];
    // Services first, the busiest first, then the add-on, which goes with what is made.
    expect(ops.map((o) => o.reference_id)).toEqual(['n1', 'n0', 'n2']);
    expect(ops[1]).toMatchObject({ create_processing: { start_minute: 45, duration_minutes: 30 }, create_category: 'Colour', create_calendar_ids: ['cal-1'] });
    expect(ops[2]).toMatchObject({ create_label: 'Toner', create_as_addon: true });
    expect(mockApi.servicesFromList).toHaveBeenCalledWith('s1', ['Perm'], ['cal-1']);
    expect(screen.getByText('Added 3 services and 1 add-on')).toBeTruthy();
  });
});

describe('checking services', () => {
  it('holds Continue until each service is checked', async () => {
    mockRefs = [decided()];
    mockCheck = check();
    mockApi.confirmService.mockResolvedValue(check({ services: [card({ checked: true })], checked: 1, summary: '1 of 1 service checked', ready: true }));
    await open();
    expect(screen.getByText('Check Root Tint to continue.')).toBeTruthy();
    await press(named('Root Tint looks right'));
    expect(mockApi.confirmService).toHaveBeenCalledWith('s1', 'tint', 'f1');
    expect(screen.getByText('33 appointments. 45 minutes. €60.00')).toBeTruthy();
    await press(screen.getByText('Continue'));
    expect(mockPush).toHaveBeenCalledWith('/import/s1/validate');
  });

  it('opens the service form, and reads the step again on coming back', async () => {
    mockRefs = [decided()];
    mockCheck = check({ services: [card({ changed: true })] });
    await open();
    expect(screen.getByText('Root Tint changed after you checked it')).toBeTruthy();
    await press(named('Edit Root Tint'));
    expect(takeServiceFormRequest()).toEqual({ kind: 'edit', serviceId: 'tint' });
    const before = mockApi.servicesCheck.mock.calls.length;
    await act(async () => mockFocus?.());
    expect(mockApi.servicesCheck.mock.calls.length).toBe(before + 1);
  });

  it('asks which option, and what becomes of add-ons and rows with a name missing', async () => {
    mockRefs = [
      decided({ resolved_entity_id: 'cut', resolved_addon_ids: ['fringe'] }),
      decided({ id: 'r3', raw_value: 'Toner', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon' }),
      name({ id: 'r4', raw_value: '', reference_type: 'staff', booking_count: 8 }),
    ];
    mockCheck = check({
      services: [card({ service_id: 'cut', name: 'Cut & Finish', can_check: false, options: CUT.options })],
      addons: [{ reference_id: 'r3', name: 'Toner', addon_name: 'Toner', text: '2 rows have no appointment to be added to.', alone: 2, orphan_action: null, orphan_service_id: null, needs_choice: true }],
      unnamed: [{ reference_id: 'r4', kind: 'staff', count: 8, text: '8 appointments have no staff member.', resolved: false }],
    });
    await open();
    expect(screen.getByText('Answer the questions above and check Cut & Finish to continue.')).toBeTruthy();
    await press(named('Cut & Finish looks right'));
    expect(mockApi.confirmService).not.toHaveBeenCalled();

    await press(named('Option for Root Tint, 33 appointments'));
    await press(named('Long hair'));
    // The add-ons the name already includes are kept.
    expect(mockApi.resolveReference).toHaveBeenLastCalledWith('s1', 'r1', expect.objectContaining({ resolved_entity_id: 'cut', resolved_variant_id: 'long', resolved_addon_ids: ['fringe'] }));

    await press(screen.getByRole('radio', { name: 'Book them as appointments of their own' }));
    await press(named('Service to book them as'));
    await press(named('Service b'));
    expect(mockApi.resolveReference).toHaveBeenLastCalledWith('s1', 'r3', { resolution_action: 'map', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon', orphan_action: 'book', orphan_service_id: 'b' });

    await press(named('Book them with'));
    await press(named('Emma B'));
    await press(named('Save'));
    expect(mockApi.resolveReference).toHaveBeenLastCalledWith('s1', 'r4', { resolution_action: 'map', resolved_entity_id: 'cal-1', resolved_entity_type: 'unified_calendar' });
  });

  const toner = { reference_id: 'r3', name: 'Toner', addon_name: 'Toner', text: '', orphan_action: null, orphan_service_id: null, needs_choice: true };
  const withToner = () => [decided(), decided({ id: 'r3', raw_value: 'Toner', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon' })];

  it('puts an add-on on the services its rows go with, in one go', async () => {
    mockRefs = withToner();
    mockCheck = check({ addons: [{ ...toner, alone: 17, offer: { count: 17, service_ids: ['tint'], label: 'Offer Toner with Root Tint', note: 'This offers Toner with Root Tint.' } }] });
    await open();
    expect(screen.getByRole('radio', { name: 'Add Toner to the 17 appointments they go with' }).props.accessibilityState).toMatchObject({ selected: true });
    await press(named('Offer Toner with Root Tint'));
    expect(mockApi.resolveReference).toHaveBeenLastCalledWith('s1', 'r3', { resolution_action: 'map', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon', offer_with_service_ids: ['tint'] });
  });

  it('adds a new service for an add-on’s rows that have no appointment', async () => {
    mockRefs = withToner();
    mockCheck = check({ addons: [{ ...toner, alone: 2 }] });
    await open();
    await press(screen.getByRole('radio', { name: 'Book them as appointments of their own' }));
    await press(named('Add Toner as a new service'));
    await press(named('Add'));
    expect(mockApi.resolveReference).toHaveBeenLastCalledWith('s1', 'r3', {
      resolution_action: 'map', resolved_entity_id: 'toner', resolved_entity_type: 'service_addon', orphan_action: 'book', orphan_create: true,
      create_label: 'Toner', create_duration_minutes: 60, create_price_pence: null, create_calendar_ids: ['cal-1', 'cal-2'],
    });
  });

  it('agrees the services that match the file together, and offers one on a calendar without opening it', async () => {
    mockRefs = [decided()];
    mockCheck = check({
      services: [
        card(),
        card({ service_id: 'gel', name: 'Gel Manicure', fingerprint: 'f2' }),
        card({ service_id: 'cut', name: 'Cut & Finish', flags: [{ code: 'not_offered', tone: 'warning', text: 'Nobody offers it.' }], offer_on: { calendar_ids: ['cal-2'], label: 'Offer it on Tom' } }),
      ],
      total: 3,
    });
    mockApi.confirmServices.mockResolvedValue(mockCheck);
    mockApi.offerServiceOn.mockResolvedValue({});
    await open();
    await press(named('Both look right'));
    expect(mockApi.confirmServices).toHaveBeenCalledWith('s1', [{ service_id: 'tint', fingerprint: 'f1' }, { service_id: 'gel', fingerprint: 'f2' }]);
    await press(named('Offer it on Tom: Cut & Finish'));
    expect(mockApi.offerServiceOn).toHaveBeenCalledWith('cut', ['cal-2']);
  });

  it('lets a client-only import straight on', async () => {
    mockRefs = [];
    mockCheck = check({ applies: false, services: [], total: 0, summary: '', ready: true });
    await open();
    expect(screen.getByText(/no services to check\. You can continue/)).toBeTruthy();
    await press(screen.getByText('Continue'));
    expect(mockPush).toHaveBeenCalledWith('/import/s1/validate');
  });
});
