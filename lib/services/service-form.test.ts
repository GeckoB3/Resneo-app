import type { ManagedService } from '@/types/services-manage';

import { DEFAULT_STAFF_MAY, type StaffMayState } from './service-form-options';
import { blankForm, formFromService, serviceSaveBody, type ServiceSaveBodyInput } from './service-form';

function service(over: Partial<ManagedService> = {}): ManagedService {
  return {
    id: 's1',
    name: 'Balayage',
    description: null,
    duration_minutes: 120,
    buffer_minutes: null,
    price_pence: 9000,
    deposit_pence: 2000,
    payment_requirement: 'deposit',
    is_active: true,
    ...over,
  } as ManagedService;
}

describe('formFromService', () => {
  it('reads a plain service into the form', () => {
    const form = formFromService(service(), ['cal-a']);
    expect(form).toMatchObject({
      name: 'Balayage',
      description: '',
      recordTemplate: null,
      duration: '120',
      buffer: '0',
      price: '90.00',
      deposit: '20.00',
      paymentReq: 'deposit',
      holdFeeMode: 'fixed',
      holdFeePercent: '',
      colour: '#3B82F6',
      categoryId: null,
      advanceDays: '90',
      noticeHours: '1',
      cancelHours: '48',
      sameDay: true,
      bookingMinuteMarks: null,
      bookingStartTimes: null,
      practitionerIds: ['cal-a'],
      isActive: true,
      staffOnly: false,
      staffMay: DEFAULT_STAFF_MAY,
      locationType: 'business_venue',
      meetingUrl: '',
      meetingInfo: '',
      urlError: null,
      processingDrafts: [],
      initialProcessingKey: '[]',
      processingFitDuration: 120,
      initialDurationMinutes: 120,
      customAvailEnabled: false,
      initialCustomKey: 'disabled',
      variantDrafts: [],
      expandedVariantKey: null,
      addonLinks: [],
      followOnIds: null,
    });
  });

  it('reads a percentage fee, a template, fixed start times, processing, a schedule and add-ons', () => {
    const rules = [{ id: 'r1', kind: 'weekly' as const, windows: { '1': [{ start: '09:00', end: '12:00' }] } }];
    const form = formFromService(
      service({
        payment_requirement: 'card_hold',
        card_hold_fee_percent: 40,
        treatment_record_template: null,
        booking_start_times: ['09:20', '11:30'],
        processing_time_blocks: [{ id: 'pb', start_minute: 30, duration_minutes: 20 }],
        custom_availability_enabled: true,
        custom_working_hours: { version: 2, rules },
        is_bookable_online: false,
        addon_groups: [
          { group: { id: 'g2', name: 'Second' }, link_sort_order: 2 },
          { group: { id: 'g1', name: 'First' }, link_sort_order: 1 },
        ],
      } as unknown as Partial<ManagedService>),
      [],
    );
    expect(form.holdFeeMode).toBe('percent');
    expect(form.holdFeePercent).toBe('40');
    expect(form.recordTemplate).toBe('');
    expect(form.bookingStartTimes).toEqual(['09:20', '11:30']);
    expect(form.processingDrafts).toEqual([{ key: 'pb', id: 'pb', start: '30', duration: '20' }]);
    expect(form.customAvailEnabled).toBe(true);
    expect(form.customSchedule).toEqual({ version: 2, rules });
    expect(form.initialCustomKey).toBe(JSON.stringify(rules));
    expect(form.staffOnly).toBe(true);
    expect(form.addonLinks).toEqual([
      { id: 'g1', name: 'First' },
      { id: 'g2', name: 'Second' },
    ]);
  });
});

describe('blankForm', () => {
  it('starts a new service at 30 minutes with no payment, on the calendars given', () => {
    const form = blankForm(['cal-a', 'cal-b']);
    expect(form).toMatchObject({
      name: '',
      recordTemplate: '',
      duration: '30',
      buffer: '0',
      paymentReq: 'none',
      practitionerIds: ['cal-a', 'cal-b'],
      processingFitDuration: 30,
      initialDurationMinutes: null,
      customSchedule: { version: 2, rules: [] },
    });
    // The new service's initial booking start key matches an untouched editor.
    expect(form.initialBookingStartKey).toBe(formFromService(service(), []).initialBookingStartKey);
  });
});

function input(over: Partial<ServiceSaveBodyInput> = {}): ServiceSaveBodyInput {
  const staffMay: StaffMayState = { ...DEFAULT_STAFF_MAY, price: true, deposit: true };
  return {
    name: '  Balayage ',
    description: '  ',
    paymentReq: 'deposit',
    colour: '#3B82F6',
    isActive: true,
    sameDay: true,
    categoryId: null,
    staffOnly: false,
    staffMay,
    locationType: 'business_venue',
    meetingUrl: '',
    meetingInfo: '',
    recordTemplate: null,
    addonLinks: [{ id: 'g1', name: 'First' }],
    followOnIds: null,
    customAvailEnabled: false,
    durationMinutes: 120,
    bufferMinutes: 0,
    pricePence: 9000,
    depositPence: 2000,
    holdPercent: null,
    holdFeeIsPercent: false,
    advance: 90,
    notice: 1,
    cancel: 48,
    builtVariants: [],
    processingToSend: undefined,
    customChanged: false,
    scheduleToSend: null,
    bookingStart: null,
    bookingStartChanged: false,
    isAdmin: true,
    treatmentRecordsOn: false,
    editingPricedService: false,
    staffMaySends: (key) => staffMay[key],
    ...over,
  };
}

describe('serviceSaveBody', () => {
  it('builds the shared fields and the admin relations', () => {
    const { depositToSend, shared, adminExtras } = serviceSaveBody(input());
    expect(depositToSend).toBe(2000);
    expect(shared).toEqual({
      name: 'Balayage',
      description: null,
      duration_minutes: 120,
      buffer_minutes: 0,
      price_pence: 9000,
      deposit_pence: 2000,
      card_hold_fee_percent: null,
      payment_requirement: 'deposit',
      colour: '#3B82F6',
      is_active: true,
      max_advance_booking_days: 90,
      min_booking_notice_hours: 1,
      cancellation_notice_hours: 48,
      allow_same_day_booking: true,
      category_id: null,
      is_bookable_online: true,
      staff_may_customize_name: false,
      staff_may_customize_description: false,
      staff_may_customize_duration: false,
      staff_may_customize_buffer: false,
      staff_may_customize_price: true,
      staff_may_customize_deposit: true,
      staff_may_customize_colour: false,
      location_type: 'business_venue',
      online_meeting_url: null,
      online_meeting_info: null,
    });
    expect(adminExtras).toEqual({ variants: [], addon_group_links: [{ addon_group_id: 'g1', sort_order: 0 }] });
  });

  it('sends only the shared fields for a staff member', () => {
    const { shared, adminExtras } = serviceSaveBody(input({ isAdmin: false }));
    expect(shared).not.toHaveProperty('category_id');
    expect(shared).not.toHaveProperty('location_type');
    expect(adminExtras).toEqual({});
  });

  it.each([
    ['deposit', false, 2000, 2000],
    ['card_hold', false, 1500, 1500],
    ['card_hold', true, 1500, null],
    ['none', false, 2000, 0],
    ['full_payment', false, 2000, 0],
    ['deposit', false, null, 0],
  ] as const)('a %s (percent %s) with %s typed sends a deposit of %s', (paymentReq, holdFeeIsPercent, depositPence, expected) => {
    const { depositToSend, shared } = serviceSaveBody(input({ paymentReq, holdFeeIsPercent, depositPence }));
    expect(depositToSend).toBe(expected);
    expect(shared.deposit_pence).toBe(expected);
  });

  it('clears a price only on an edit of a priced service', () => {
    expect(serviceSaveBody(input({ pricePence: null, editingPricedService: true })).shared.price_pence).toBeNull();
    expect(serviceSaveBody(input({ pricePence: null })).shared.price_pence).toBeUndefined();
  });

  it('sends the online meeting link and info, and the record template while the feature is on', () => {
    const { shared } = serviceSaveBody(
      input({
        locationType: 'online',
        meetingUrl: 'meet.example.com/abc',
        meetingInfo: '  Join five minutes early ',
        treatmentRecordsOn: true,
        recordTemplate: '  Notes ',
      }),
    );
    expect(shared.online_meeting_url).toMatch(/^https?:\/\/meet\.example\.com\/abc$/);
    expect(shared.online_meeting_info).toBe('Join five minutes early');
    expect(shared).toHaveProperty('treatment_record_template', 'Notes');
  });

  it('sends the follow-ons, processing, schedule and booking start only when changed', () => {
    const schedule = { version: 2 as const, rules: [] };
    const { adminExtras } = serviceSaveBody(
      input({
        followOnIds: ['f1'],
        processingToSend: [],
        customChanged: true,
        customAvailEnabled: true,
        scheduleToSend: schedule,
        bookingStartChanged: true,
        bookingStart: { booking_interval_minutes: 30, booking_minute_marks: null, booking_start_times: ['09:00'] },
      }),
    );
    expect(adminExtras).toMatchObject({
      follow_on_group_ids: ['f1'],
      processing_time_blocks: [],
      custom_availability_enabled: true,
      custom_working_hours: schedule,
      booking_interval_minutes: 30,
      booking_minute_marks: null,
      booking_start_times: ['09:00'],
    });
  });
});
