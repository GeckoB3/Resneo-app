/**
 * The questions Check your files asks about a whole group of appointments (import review B6, B7).
 * Kept identical in the web and the app (`lib/import/setting-choice-copy.ts`). No em-dashes.
 */
export interface SettingChoiceCopy<V extends string> {
  setting: string;
  title: string;
  body: string;
  legend: string;
  options: ReadonlyArray<{ value: V; label: string }>;
}

export function pastOutcomeCopy(count: number): SettingChoiceCopy<'completed' | 'booked'> {
  const one = count === 1;
  return {
    setting: 'past_not_started_outcome',
    title: `${count.toLocaleString('en-GB')} past ${one ? 'appointment has' : 'appointments have'} no outcome`,
    body: `Your file marks ${one ? 'it' : 'them'} as booked, or says nothing, though the date has passed.`,
    legend: `Import ${one ? 'it' : 'them'} as`,
    options: [
      { value: 'completed', label: `Completed, so ${one ? 'it counts as a visit' : 'they count as visits'}` },
      { value: 'booked', label: 'Booked, as your file says' },
    ],
  };
}

export function changedAppointmentsCopy(count: number): SettingChoiceCopy<'update' | 'leave'> {
  const one = count === 1;
  return {
    setting: 'changed_appointments',
    title: `${count.toLocaleString('en-GB')} ${one ? 'appointment has' : 'appointments have'} changed in your old system`,
    body: `${one ? 'It is' : 'They are'} already in ResNeo from an earlier import, and ${one ? 'has' : 'have'} been moved, cancelled or finished in your old system since. Appointments your team has changed in ResNeo are never touched.`,
    legend: `What should we do with ${one ? 'it' : 'them'}?`,
    options: [
      { value: 'update', label: `Update ${one ? 'it' : 'them'} to match your old system` },
      { value: 'leave', label: `Leave ${one ? 'it' : 'them'} as ${one ? 'it is' : 'they are'} in ResNeo` },
    ],
  };
}
