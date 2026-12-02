import { noCalendarsCopy } from '@/lib/calendar/no-calendars-copy';

describe('noCalendarsCopy (AP-2)', () => {
  it('offers an admin a button to add a calendar in the app', () => {
    expect(noCalendarsCopy('admin')).toEqual({
      title: 'No calendars yet',
      message: 'Add a calendar for each person or room clients can book.',
      actionLabel: 'Add a calendar',
    });
  });

  it('tells a team member to ask their admin, with no button', () => {
    for (const role of ['staff', 'front_desk']) {
      expect(noCalendarsCopy(role)).toEqual({ title: 'No calendars yet', message: 'Ask your admin to add your calendar.' });
    }
  });

  it('never sends anyone to the web dashboard or says practitioners', () => {
    for (const role of ['admin', 'staff', null]) {
      const { title, message } = noCalendarsCopy(role);
      expect(`${title} ${message}`).not.toMatch(/practitioner|web dashboard/i);
    }
  });
});
