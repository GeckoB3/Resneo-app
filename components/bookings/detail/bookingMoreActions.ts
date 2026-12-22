import type { Href } from 'expo-router';

import type { MoreAction } from '@/components/bookings/detail/BookingActionBar';
import type { ClassMoveTarget } from '@/components/bookings/ClassSessionMoveSheet';
import type { ResourceMoveTarget } from '@/components/bookings/ResourceMoveSheet';
import type { RescheduleFreeTimesFor } from '@/components/calendar/RescheduleFreeTimes';
import type { RescheduleTarget } from '@/components/calendar/RescheduleSheet';
import type { AppointmentVisit, VisitEditTarget } from '@/lib/booking/appointment-visit';
import type { BookingMoveKind } from '@/lib/booking/move-kind';
import type { LinkedBookingContext } from '@/lib/linked/linked-detail-policy';
import { writeRebookBootstrap } from '@/lib/rebook-bootstrap';
import type { BookingDetail } from '@/types/booking-detail';

export const MORE_ACTION_LABELS = {
  call: 'Call',
  email: 'Email',
  move: 'Move',
  reschedule: 'Reschedule',
  modify: 'Modify',
  rebook: 'Rebook',
  newForClient: 'New for client',
} as const;

/** The one entry that moves the booking, whatever kind it is: the bar takes it as its main button before the day. */
export const MOVE_ACTION_KEY = 'move';

const CALENDAR_ICON = { ios: 'calendar', android: 'event', web: 'event' } as const;

export interface MoreActionsInput {
  booking: BookingDetail;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  contactLinks: { call: (v: string) => void; email: (v: string) => void };
  /** Opens another screen, closing the sheet the booking is in. */
  leaveTo: (href: Href) => void;
  linked: LinkedBookingContext | null;
  /** How the booking is moved, or null when it is not (`bookingMoveKind`). */
  moveKind: BookingMoveKind | null;
  canModify: boolean;
  canRebook: boolean;
  isAppointmentBooking: boolean;
  isTable: boolean;
  visit: AppointmentVisit | null;
  visitEdit: VisitEditTarget | null;
  durationMinutes: number | null | undefined;
  rowDurationMinutes: number | null | undefined;
  openModify: () => void;
  setClassMoveTarget: (t: ClassMoveTarget) => void;
  setResourceMoveTarget: (t: ResourceMoveTarget) => void;
  setRescheduleTarget: (t: RescheduleTarget) => void;
}

/** What the Reschedule sheet asks free times for; null where one person's one list cannot answer. */
export function freeTimesFor(
  input: Pick<MoreActionsInput, 'booking' | 'isAppointmentBooking' | 'isTable' | 'visit' | 'visitEdit' | 'linked'>,
): RescheduleFreeTimesFor | null {
  const { booking, visit } = input;
  const serviceId = booking.appointment_service_id ?? booking.service_item_id ?? null;
  const practitionerId = booking.calendar_id ?? booking.practitioner_id ?? null;
  if (!input.isAppointmentBooking || input.isTable || !serviceId || !practitionerId) return null;
  // A visit moves whole: with several people or days there is no one list of times it fits.
  if (visit && (visit.spansDays || visit.spansCalendars || !input.visitEdit)) return null;
  return {
    serviceId,
    practitionerId,
    variantId: booking.service_variant_id ?? null,
    ownerVenueId: input.linked?.venueId ?? null,
  };
}

/** The client as a new booking's form takes them, joined to this client (roles plan §5.6). */
function bootstrapGuest(booking: BookingDetail) {
  const g = booking.guest;
  return {
    guestId: booking.guest_id,
    firstName: g?.first_name ?? undefined,
    lastName: g?.last_name ?? undefined,
    email: g?.email ?? null,
    phone: g?.phone ?? null,
  };
}

/**
 * The booking sheet's More menu (DD-16): everything that used to sit in the hero's quick-action row
 * above Start and Check out. Same rules as before; only where they are drawn changed.
 */
export function bookingMoreActions(input: MoreActionsInput): MoreAction[] {
  const { booking, guestName, linked, leaveTo } = input;
  // A partner's guest is booked at the partner's venue (web: the form opens over the owner venue).
  const linkedFormParams = linked ? { ownerVenueId: linked.venueId, ownerVenueName: linked.venueName } : undefined;
  const items: MoreAction[] = [];
  const { guestPhone, guestEmail } = input;

  if (guestPhone) {
    items.push({
      key: 'call',
      label: MORE_ACTION_LABELS.call,
      icon: { ios: 'phone.fill', android: 'call', web: 'call' },
      onPress: () => input.contactLinks.call(guestPhone),
    });
  }
  if (guestEmail) {
    items.push({
      key: 'email',
      label: MORE_ACTION_LABELS.email,
      icon: { ios: 'envelope.fill', android: 'mail', web: 'mail' },
      onPress: () => input.contactLinks.email(guestEmail),
    });
  }
  if (input.moveKind === 'class') {
    items.push({
      key: MOVE_ACTION_KEY,
      label: MORE_ACTION_LABELS.move,
      icon: CALENDAR_ICON,
      onPress: () =>
        input.setClassMoveTarget({
          bookingId: booking.id,
          guestName,
          classInstanceId: booking.class_instance_id ?? '',
          partySize: booking.party_size ?? 1,
          ownerVenueId: linked?.venueId ?? null,
          // The version this sheet opens on (web QA X-F2).
          updatedAt: booking.updated_at ?? null,
        }),
    });
  }
  if (input.moveKind === 'resource') {
    items.push({
      key: MOVE_ACTION_KEY,
      label: MORE_ACTION_LABELS.move,
      icon: CALENDAR_ICON,
      onPress: () =>
        input.setResourceMoveTarget({
          bookingId: booking.id,
          guestName,
          resourceId: booking.resource_id ?? booking.calendar_id ?? '',
          resourceName: booking.practitioner_name ?? null,
          date: booking.booking_date,
          time: booking.booking_time,
          durationMinutes: input.rowDurationMinutes ?? null,
          updatedAt: booking.updated_at ?? null,
        }),
    });
  }
  if (input.moveKind === 'reschedule') {
    const visit = input.visit;
    items.push({
      key: MOVE_ACTION_KEY,
      label: MORE_ACTION_LABELS.reschedule,
      icon: CALENDAR_ICON,
      onPress: () =>
        input.setRescheduleTarget({
          id: booking.id,
          guestName,
          date: booking.booking_date,
          time: visit ? `${visit.startHm}:00` : booking.booking_time,
          // A visit over several days has no one length to step; null hides the control and the
          // move stays a shift.
          durationMinutes: visit?.spansDays ? null : (input.durationMinutes ?? null),
          keepLength: input.isAppointmentBooking && !input.isTable,
          visit: input.visitEdit,
          linkedVisitId: booking.linked_visit_id ?? null,
          updatedAt: booking.updated_at ?? null,
          freeTimes: freeTimesFor(input),
        }),
    });
  }
  if (input.canModify) {
    items.push({
      key: 'modify',
      label: MORE_ACTION_LABELS.modify,
      icon: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
      onPress: input.openModify,
    });
  }
  if (booking.guest_id && input.canRebook) {
    items.push({
      key: 'rebook',
      label: MORE_ACTION_LABELS.rebook,
      icon: { ios: 'arrow.clockwise', android: 'autorenew', web: 'autorenew' },
      // Pre-select the same service, calendar and variant (for an appointment) AND the client, via
      // the one-shot rebook bootstrap that /booking/new applies on mount. Falls back to the
      // client-id prefill when there is no appointment to repeat.
      onPress: () =>
        void (async () => {
          // openModify's id fallbacks (calendar_id / service_item_id), so unified-scheduling
          // bookings rebook too.
          const practitionerId = booking.practitioner_id ?? booking.calendar_id ?? null;
          const serviceId = booking.appointment_service_id ?? booking.service_item_id ?? null;
          const hasAppointment = Boolean(practitionerId && serviceId);
          if (hasAppointment || booking.guest) {
            await writeRebookBootstrap({
              v: 1,
              guest: bootstrapGuest(booking),
              ...(hasAppointment
                ? {
                    appointment: {
                      serviceId: serviceId as string,
                      practitionerId: practitionerId as string,
                      variantId: booking.service_variant_id ?? null,
                      // THIS row's length, not the visit's span: rebooking seeds one service, so a
                      // visit's 135 minutes would propose a 135-minute booking of a 60-minute service.
                      durationMinutes: input.rowDurationMinutes ?? null,
                    },
                  }
                : {}),
            });
            leaveTo({ pathname: '/booking/new', ...(linkedFormParams ? { params: linkedFormParams } : {}) });
            return;
          }
          leaveTo({ pathname: '/booking/new', params: linkedFormParams ?? { guestId: booking.guest_id } });
        })(),
    });
    items.push({
      key: 'new-for-client',
      label: MORE_ACTION_LABELS.newForClient,
      icon: { ios: 'plus.circle', android: 'add_circle', web: 'add_circle' },
      // A blank new booking seeded with ONLY this client (no service or calendar), so staff can pick
      // a fresh offering.
      onPress: () =>
        void (async () => {
          await writeRebookBootstrap({ v: 1, guest: bootstrapGuest(booking) });
          leaveTo({ pathname: '/booking/new', ...(linkedFormParams ? { params: linkedFormParams } : {}) });
        })(),
    });
  }
  return items;
}
