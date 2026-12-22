import type { BookingDetail } from '@/types/booking-detail';

/**
 * How this booking is moved from its sheet, or null when it is not: a class goes to another
 * session, a resource to another free slot, everything else through Reschedule. An event is
 * cancelled and booked again. One rule for the More menu and for the main button, which is this
 * same move on the days before the booking (UX audit AD-9).
 */
export type BookingMoveKind = 'class' | 'resource' | 'reschedule';

export function bookingMoveKind(input: {
  booking: Pick<BookingDetail, 'class_instance_id' | 'resource_id' | 'calendar_id'>;
  canReschedule: boolean;
  isClassBooking: boolean;
  isEventBooking: boolean;
  isResourceBooking: boolean;
  /** A partner's booking: the staff resource routes read our own venue only. */
  linked: boolean;
}): BookingMoveKind | null {
  const { booking } = input;
  if (!input.canReschedule || input.isEventBooking) return null;
  if (input.isClassBooking) return booking.class_instance_id ? 'class' : null;
  if (input.isResourceBooking) {
    return !input.linked && (booking.resource_id || booking.calendar_id) ? 'resource' : null;
  }
  return 'reschedule';
}
