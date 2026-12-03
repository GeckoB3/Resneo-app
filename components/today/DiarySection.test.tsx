/**
 * DiarySection title (web QA A-2, 2026-09-23). The tiles count appointments only,
 * but the diary lists every booking today, classes, events and resources included.
 * So an appointments venue with other booking types on calls it "Today's bookings".
 *
 * jest hoists mock factories above imports, so closed-over vars are `mock*`.
 */
import { render, screen } from '@testing-library/react-native';

import { DiarySection, diaryRowDetail } from './DiarySection';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/bookings/BookingDetailSheet', () => ({ BookingDetailSheet: () => null }));

describe('DiarySection', () => {
  it("is \"Today's appointments\" when every booking is an appointment", async () => {
    await render(
      <DiarySection recentBookings={[]} isAppointment tableFocusSecondariesEnabled={false} />,
    );
    expect(screen.getByText("Today's appointments")).toBeTruthy();
    expect(screen.getByText('No appointments today')).toBeTruthy();
  });

  it("is \"Today's bookings\" when the venue runs other booking types too", async () => {
    await render(
      <DiarySection
        recentBookings={[]}
        isAppointment
        tableFocusSecondariesEnabled={false}
        listsOtherTypes
      />,
    );
    expect(screen.getByText("Today's bookings")).toBeTruthy();
    expect(screen.getByText('No bookings today')).toBeTruthy();
    expect(screen.getByText('All bookings →')).toBeTruthy();
  });

  it('names the service and who it is with on each row (phone test, 3 Dec 2026)', async () => {
    const row = {
      id: 'b1',
      time: '09:45',
      party_size: 1,
      status: 'Booked',
      guest_name: 'Andrew Courtney',
      deposit_status: 'Not Required',
      kind_label: 'Appointment',
      booking_model: 'unified_scheduling',
      service_name: 'Beard Trim',
      staff_name: 'Ella',
    };
    await render(
      <DiarySection recentBookings={[row]} isAppointment tableFocusSecondariesEnabled={false} listsOtherTypes />,
    );
    expect(screen.getByText('Beard Trim · Ella')).toBeTruthy();
    expect(screen.queryByText('Appointment')).toBeNull();
  });
});

describe('diaryRowDetail', () => {
  const base = { party_size: 1, booking_model: 'unified_scheduling', kind_label: 'Appointment' };
  it('joins several services and people as the web sends them', () => {
    expect(diaryRowDetail({ ...base, service_name: 'Cut + Colour', staff_name: 'Anna, Ben' }, true, false, true)).toBe(
      'Cut + Colour · Anna, Ben',
    );
    expect(diaryRowDetail({ ...base, service_name: 'Cut', staff_name: null }, true, false, true)).toBe('Cut');
  });
  it('falls back to the type for an older web that sends no service', () => {
    expect(diaryRowDetail(base, true, false, true)).toBe('Appointment');
    expect(diaryRowDetail(base, true, false, false)).toBe('');
  });
});
