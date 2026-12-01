/**
 * QA-8 leftover, app parity (web SVC-F15): attendance no longer needs "Class packs, courses &
 * memberships". The roster said "Class check-in is not included in this plan" only after a
 * refused tap. It now reads the server's `can_manage_attendance` up front, and its words no longer
 * blame the plan for a feature it has.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('expo-symbols', () => ({ SymbolView: 'SymbolView' }));
jest.mock('@/components/ui/Sheet', () => ({ Sheet: () => null }));
jest.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
jest.mock('@/providers/VenueProvider', () => ({
  useVenueContext: () => ({ venue: { current_user_role: 'staff', currency: 'GBP' } }),
}));
jest.mock('@/lib/reports/csv-export', () => ({ buildAndShareCsv: jest.fn() }));

let mockAttendees: unknown = null;
jest.mock('@/lib/queries/useClassesManage', () => ({
  useClassInstanceAttendees: () => ({
    data: mockAttendees,
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
  useCheckInAttendee: () => ({ mutate: jest.fn(), isPending: false }),
  useNoShowAttendee: () => ({ mutate: jest.fn(), isPending: false }),
  useCheckInAll: () => ({ mutate: jest.fn(), isPending: false }),
  useCancelClassInstance: () => ({ mutate: jest.fn(), isPending: false }),
}));

import { ClassRosterView } from '@/components/classes/ClassRosterView';
import type { ViewerAccess } from '@/lib/roles/roles';
import { ViewerAccessProvider } from '@/providers/ViewerAccessProvider';

const session = {
  classInstanceId: 'ci1',
  date: '2030-01-10',
  startTime: '10:00',
  endTime: '11:00',
  name: 'Yoga',
  accentColour: null,
  calendarId: null,
  capacity: 10,
  bookedSpots: 1,
};

const attendee = {
  booking_id: 'b1',
  status: 'Booked',
  party_size: 1,
  guest_name: 'Ada Lovelace',
};

async function renderAs(access: ViewerAccess) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ViewerAccessProvider value={access}>{children}</ViewerAccessProvider>
  );
  await render(<ClassRosterView session={session} onBack={jest.fn()} onOpenBooking={jest.fn()} />, { wrapper });
}

const access: ViewerAccess = { canSeeClientContact: true, canExportClients: true, otherDiaries: 'book' };

describe('the class roster and attendance', () => {
  it('offers Check in when the server says attendance can be taken', async () => {
    mockAttendees = { class_instance_id: 'ci1', can_manage_attendance: true, attendees: [attendee] };
    await renderAs(access);
    expect(screen.getByText('Check in')).toBeTruthy();
  });

  it('hides Check in up front, with a note, when the server says attendance cannot be taken here', async () => {
    mockAttendees = { class_instance_id: 'ci1', can_manage_attendance: false, attendees: [attendee] };
    await renderAs(access);
    expect(screen.queryByText('Check in')).toBeNull();
    expect(screen.queryByText(/not included in this plan/)).toBeNull();
    expect(
      screen.getByText(
        'Attendance cannot be taken for classes at this business. Tap an attendee to update their booking (confirm, start or cancel).',
      ),
    ).toBeTruthy();
  });
});
