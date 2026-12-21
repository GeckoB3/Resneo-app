/**
 * C2: the sentences that carry a consequence.
 *
 * A dialog that opens and says the wrong thing passes any test that only asks
 * whether a dialog opened, so these read the strings. Two of them are about
 * money and one is about whether somebody turns up to an appointment without a
 * signed form.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import React from 'react';

import { BookingDetailBody } from '@/components/customer/BookingDetailBody';
import { BookingExtras } from '@/components/customer/BookingExtras';
import { cancelConsequence, cancelMessage } from '@/components/customer/BookingActions';
import type { CustomerBookingDetail } from '@/lib/queries/useCustomerBookings';

jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }));
jest.mock('@/lib/queries/useCustomerAccount', () => ({
  useCustomerPayments: () => ({
    data: { payments: [{ id: 'p1', booking_id: 'b-1', venue_id: 'v-1', method: 'online', status: 'refunded', amount_pence: 2000, currency: 'GBP', purpose: 'deposit', created_at: '2026-12-01T10:00:00Z' }] },
  }),
}));

const BASE: CustomerBookingDetail = {
  booking_id: 'bk-1',
  venue_id: 'v-1',
  venue_name: 'The Studio',
  venue_phone: null,
  booking_date: '2026-09-10',
  booking_time: '10:00:00',
  booking_end_time: '10:30:00',
  party_size: 1,
  status: 'confirmed',
  booking_model: 'appointment',
  is_appointment: true,
  practitioner_id: 'pr-1',
  practitioner_name: 'Alex',
  appointment_service_id: 'svc-1',
  appointment_service_name: 'Haircut',
  event_name: null,
  class_type_name: null,
  resource_name: null,
  deposit_paid: false,
  deposit_amount_pence: null,
  cancellation_deadline: null,
  refund_notice_hours: 24,
  guest_attendance_confirmed_at: null,
  part_of_course: false,
  location: { type: 'venue', address: '1 High Street', map_url: null },
  notes: [],
  compliance_forms: [],
  compliance_forms_checked: true,
};

function renderBody(overrides: Partial<CustomerBookingDetail> = {}) {
  return render(<BookingDetailBody booking={{ ...BASE, ...overrides }} />);
}

describe('the forms section has three states, not two', () => {
  it('says nothing when the check ran and found nothing', async () => {
    const { queryByText } = await renderBody();
    expect(queryByText(/could not check/i)).toBeNull();
    expect(queryByText(/BEFORE YOU ARRIVE/)).toBeNull();
  });

  it('lists a form that is outstanding', async () => {
    const { getByText } = await renderBody({
      compliance_forms: [{ name: 'Health questionnaire', url: 'https://example.test/f/1' }],
    });
    expect(getByText('Health questionnaire')).toBeTruthy();
  });

  it('says so out loud when the check FAILED', async () => {
    /*
      The state the web went out of its way to carry across, and the one it
      would be easiest to drop. An empty list with `checked: false` means "we do
      not know", and rendering nothing would tell somebody with an unsigned
      waiver that they are ready to go. They would find out at the door.
    */
    const { getByText } = await renderBody({
      compliance_forms: [],
      compliance_forms_checked: false,
    });
    expect(getByText(/could not check whether this booking needs a form/i)).toBeTruthy();
  });
});

describe('the status line reads the value the API sends', () => {
  // G19: the API sends "Cancelled" and "No-Show", not lower-case keys. A
  // cancelled booking used to read BOOKED.
  it('says CANCELLED for a cancelled booking', async () => {
    const { getByText } = await renderBody({ status: 'Cancelled' });
    expect(getByText('CANCELLED')).toBeTruthy();
  });

  it('says MISSED for a no-show', async () => {
    const { getByText } = await renderBody({ status: 'No-Show' });
    expect(getByText('MISSED')).toBeTruthy();
  });

  it('says BOOKED for a booked appointment', async () => {
    const { getByText } = await renderBody({ status: 'Booked' });
    expect(getByText('BOOKED')).toBeTruthy();
  });
});

describe('where it happens', () => {
  it('names the venue for an ordinary booking', async () => {
    const { getByText } = await renderBody();
    expect(getByText('The Studio')).toBeTruthy();
  });

  it('does NOT print the venue address for an appointment at the customer’s own address', async () => {
    /*
      A mobile practitioner comes to you. A screen that always printed the
      venue's address would send their client to an address they should not go
      to, on the day.
    */
    const { getByText, queryByText } = await renderBody({
      location: { type: 'client_address', address: '4 Elm Road', map_url: null },
    });
    expect(getByText('At your address')).toBeTruthy();
    expect(queryByText('1 High Street')).toBeNull();
  });

  it('says online when it is online', async () => {
    const { getByText } = await renderBody({
      location: { type: 'online', address: null, map_url: null },
    });
    expect(getByText('Online')).toBeTruthy();
  });
});

describe('a session of a course says so before anything can be changed', () => {
  it('warns that a change affects this session only', async () => {
    // Somebody who reads "change booking" as "move my course" finds five
    // sessions still in the old slot.
    const { getByText } = await renderBody({ part_of_course: true });
    expect(getByText(/this session only/i)).toBeTruthy();
  });

  it('says nothing of the sort for a standalone booking', async () => {
    const { queryByText } = await renderBody();
    expect(queryByText(/this session only/i)).toBeNull();
  });
});

describe('what cancelling costs, said before the person commits', () => {
  const cancel = (o: Partial<CustomerBookingDetail> = {}) => cancelConsequence({ ...BASE, ...o });

  it('always says it cannot be undone from here', async () => {
    // The portal has no un-cancel. Booking again is a different booking, and at
    // a busy venue the slot may be gone by the time they realise.
    expect(cancel()).toMatch(/cannot be undone/i);
  });

  it('warns that a paid deposit may be lost when the free window has passed', async () => {
    /*
      The line that matters most. Somebody who cancels inside the notice period
      and only afterwards discovers the deposit is gone has been charged by a
      button that did not warn them.
    */
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const text = cancel({
      deposit_paid: true,
      deposit_amount_pence: 2000,
      cancellation_deadline: yesterday,
    });
    expect(text).toMatch(/may not be refunded/i);
  });

  it('reassures when the cancellation is still in time', async () => {
    // The same fact the other way round. Staying silent here would make every
    // cancellation feel like a loss.
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const text = cancel({
      deposit_paid: true,
      deposit_amount_pence: 2000,
      cancellation_deadline: nextWeek,
    });
    expect(text).toMatch(/should be refunded/i);
  });

  it('says nothing about deposits when none was paid', async () => {
    // A refund sentence on a booking with no deposit is a question the customer
    // then has to resolve for themselves.
    expect(cancel()).not.toMatch(/refund/i);
  });

  it('says the rest of a course stays booked', async () => {
    const text = cancel({ part_of_course: true });
    expect(text).toMatch(/rest of your course stays booked/i);
  });

  it('uses no em-dashes, which the product forbids in customer copy', async () => {
    const all = [
      cancel(),
      cancel({ part_of_course: true, deposit_paid: true, deposit_amount_pence: 2000 }),
    ].join(' ');
    expect(all).not.toContain('—');
  });
});

describe('the cancel wording comes from the server when it sends it (20 Dec 2026)', () => {
  it("uses the web manage page's lines, which warn of a held card's no-show fee", () => {
    const text = cancelMessage({
      ...BASE,
      cancel_consequences: ['SV Studio may charge a no-show fee of up to £20.00 because the free cancellation time has passed.'],
    });
    expect(text).toContain('no-show fee of up to £20.00');
    expect(text).toContain('This cannot be undone from here.');
  });

  it("falls back to the app's own wording for an older server", () => {
    expect(cancelMessage({ ...BASE })).toBe(cancelConsequence({ ...BASE }));
  });
});

describe('what the web booking page showed and the app now does (20 Dec 2026)', () => {
  const renderExtras = (o: Partial<CustomerBookingDetail> = {}) => 
    render(
      <QueryClientProvider client={new QueryClient()}>
        <BookingExtras booking={{ ...BASE, ...o }} />
      </QueryClientProvider>,
    );

  it("shows the business's notes before the visit", async () => {
    const { getByText } = await renderExtras({ pre_appointment_instructions: 'Please arrive with clean hair.' });
    expect(getByText('BEFORE YOUR VISIT')).toBeTruthy();
    expect(getByText('Please arrive with clean hair.')).toBeTruthy();
  });

  it('says who cancelled', async () => {
    const { getByText } = await renderExtras({ status: 'Cancelled', cancelled_by: 'venue', venue_name: 'SV Studio' });
    expect(getByText('SV Studio cancelled this booking.')).toBeTruthy();
  });

  it('offers a deposit that is due, and lists the payments with a refund marked', async () => {
    const { getByText } = await renderExtras({ deposit_amount_pence: 700, deposit_due_pence: 1500, deposit_payment_link: 'https://pay.test/b/abc' });
    expect(getByText('Pay deposit')).toBeTruthy();
    // The whole visit's payment, not this service's share.
    expect(getByText(/A deposit of £15\.00/)).toBeTruthy();
    expect(getByText(/£20\.00 · Refunded/)).toBeTruthy();
  });
});
