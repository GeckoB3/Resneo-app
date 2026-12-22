import { CLIENT_SEARCH_RESULT_LIMIT } from '@/components/calendar/calendar-client-search';

/** What the Appointments search looked through, said plainly (UX audit AD-4). */
export function clientSearchNote(input: {
  loading: boolean;
  moreClients: boolean;
  datesShown: string;
  linkedShown: boolean;
}): string {
  if (input.loading) return 'Looking through every date…';
  return [
    input.moreClients
      ? `Showing the first ${CLIENT_SEARCH_RESULT_LIMIT} clients who match, on every date. Type more of the name to narrow it.`
      : 'We looked through every date, past and upcoming, for clients who match.',
    input.linkedShown ? `Bookings at linked businesses are only the ones on ${input.datesShown}.` : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** The empty list under a search: what was typed, and where we looked. */
export function clientSearchEmpty(input: {
  search: string;
  /** Every date was searched; false when only the dates shown were. */
  everyDate: boolean;
  datesShown: string;
  filtersOn: boolean;
}): { title: string; message: string } {
  const where = input.everyDate
    ? `We looked for clients on every date, and for services and booking references on ${input.datesShown}.`
    : `We looked at the bookings on ${input.datesShown}.`;
  return {
    title: `No match for "${input.search.trim()}"`,
    message: input.filtersOn ? `${where} Your filters are still on.` : where,
  };
}
