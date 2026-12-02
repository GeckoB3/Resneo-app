/**
 * The empty Calendar tab, by role (AP-2, review 2 Dec 2026). It told everyone to add
 * "practitioners on the web dashboard", though an admin can add calendars in the app
 * (More, Calendar availability, Calendars), and a team member cannot add them at all.
 */
export interface NoCalendarsCopy {
  title: string;
  message: string;
  /** Only for an admin: opens the Calendars tab of Calendar availability. */
  actionLabel?: string;
}

/** `role` is the signed-in staff role, or null while it is still loading. */
export function noCalendarsCopy(role: string | null | undefined): NoCalendarsCopy {
  if (role === 'admin') {
    return {
      title: 'No calendars yet',
      message: 'Add a calendar for each person or room clients can book.',
      actionLabel: 'Add a calendar',
    };
  }
  if (role) {
    return { title: 'No calendars yet', message: 'Ask your admin to add your calendar.' };
  }
  return { title: 'No calendars yet', message: 'Calendars appear here once they are added.' };
}

/** Where "Add a calendar" goes: the Calendars tab of Calendar availability. */
export const ADD_CALENDAR_ROUTE = '/availability?tab=team';
