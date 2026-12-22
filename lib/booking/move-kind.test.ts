import { bookingMoveKind } from '@/lib/booking/move-kind';

const base = {
  booking: { class_instance_id: null, resource_id: null, calendar_id: 'cal' },
  canReschedule: true,
  isClassBooking: false,
  isEventBooking: false,
  isResourceBooking: false,
  linked: false,
};

describe('bookingMoveKind', () => {
  it('moves an appointment through Reschedule, a class to a session, a resource to a slot', () => {
    expect(bookingMoveKind(base)).toBe('reschedule');
    expect(bookingMoveKind({ ...base, isClassBooking: true, booking: { ...base.booking, class_instance_id: 'c1' } })).toBe('class');
    expect(bookingMoveKind({ ...base, isResourceBooking: true })).toBe('resource');
  });

  it('offers no move where there is none', () => {
    expect(bookingMoveKind({ ...base, canReschedule: false })).toBeNull();
    expect(bookingMoveKind({ ...base, isEventBooking: true })).toBeNull();
    expect(bookingMoveKind({ ...base, isClassBooking: true })).toBeNull();
    // The staff resource routes read our own venue only.
    expect(bookingMoveKind({ ...base, isResourceBooking: true, linked: true })).toBeNull();
  });
});
