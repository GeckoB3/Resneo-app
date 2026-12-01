import { upcomingNeedLine } from '@/components/clients/ComplianceSection';

// Web CLI-F20: the client's record lists the forms their upcoming bookings need.
describe('upcomingNeedLine', () => {
  it('says what is owed and for which booking', () => {
    expect(
      upcomingNeedLine({
        compliance_type_id: 't',
        compliance_type_name: 'PPD Patch Test',
        state: 'missing',
        booking_id: 'b',
        booking_date: '2026-12-04',
        booking_time: '10:00:00',
      }),
    ).toBe('Not on file. Needed for the booking on Fri 4 Dec at 10:00.');
    expect(
      upcomingNeedLine({
        compliance_type_id: 't',
        compliance_type_name: 'PPD Patch Test',
        state: 'expired',
        booking_id: 'b',
        booking_date: '2026-12-04',
        booking_time: null,
      }),
    ).toBe('Expired. Needed for the booking on Fri 4 Dec.');
  });
});
