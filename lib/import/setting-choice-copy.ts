/**
 * The questions Check your files asks about a whole group of rows (import review B6, B7; plan
 * section 15).
 * Kept identical in the web and the app (`lib/import/setting-choice-copy.ts`). No em-dashes.
 */
export interface SettingChoiceCopy<V extends string> {
  setting: string;
  title: string;
  body: string;
  legend: string;
  options: readonly { value: V; label: string }[];
}

export function pastOutcomeCopy(count: number): SettingChoiceCopy<'completed' | 'no_show' | 'booked'> {
  const one = count === 1;
  return {
    setting: 'past_not_started_outcome',
    title: `${count.toLocaleString('en-GB')} past ${one ? 'appointment has' : 'appointments have'} no outcome`,
    body: `Your file marks ${one ? 'it' : 'them'} as booked, or says nothing, though the date has passed.`,
    legend: `Import ${one ? 'it' : 'them'} as`,
    options: [
      { value: 'completed', label: `Completed, so ${one ? 'it counts as a visit' : 'they count as visits'}` },
      { value: 'no_show', label: `No-shows, as nobody checked ${one ? 'it' : 'them'} out` },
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

export function bannedClientsCopy(count: number): SettingChoiceCopy<'block' | 'leave'> {
  const one = count === 1;
  return {
    setting: 'banned_clients',
    title: `${count.toLocaleString('en-GB')} ${one ? 'client is' : 'clients are'} banned in your old system`,
    body: `A block stops ${one ? 'this client' : 'them'} booking online. Your team can still book them in, and can take the block off from the client's page. The list below says who ${one ? 'it is' : 'they are'}.`,
    legend: `Should ResNeo block ${one ? 'this client' : 'these clients'}?`,
    options: [
      { value: 'block', label: 'Yes, block them from booking online' },
      { value: 'leave', label: 'No, bring them in without a block' },
    ],
  };
}

export function archivedClientsCopy(count: number): SettingChoiceCopy<'tag' | 'skip'> {
  const one = count === 1;
  return {
    setting: 'archived_clients',
    title: `${count.toLocaleString('en-GB')} ${one ? 'client is' : 'clients are'} archived in your old system`,
    body: 'An archived client who has appointments in your files still comes in with them, whatever you choose.',
    legend: `Bring ${one ? 'this client' : 'these clients'} in?`,
    options: [
      { value: 'tag', label: 'Yes, tagged "archived" and with marketing turned off' },
      { value: 'skip', label: 'No, leave them out' },
    ],
  };
}

/** A question to show, with the answer it has, or null when the owner has still to give one. */
export interface SettingChoiceShown extends SettingChoiceCopy<string> {
  initial: string | null;
}

/** Every question the last check raised about a whole group, in the order they are asked. */
export function settingChoices(
  summary: {
    changed_in_old_system_rows?: number;
    past_not_started_rows?: number;
    banned_clients?: number;
    archived_clients?: number;
  } | null,
  settings: {
    changed_appointments?: string | null;
    past_not_started_outcome?: string | null;
    banned_clients?: string | null;
    archived_clients?: string | null;
  } | null,
): SettingChoiceShown[] {
  const out: SettingChoiceShown[] = [];
  const add = (count: number | undefined, copy: (n: number) => SettingChoiceCopy<string>, initial: string | null) => {
    if (count && count > 0) out.push({ ...copy(count), initial });
  };
  add(summary?.banned_clients, bannedClientsCopy, settings?.banned_clients ?? null);
  add(summary?.archived_clients, archivedClientsCopy, settings?.archived_clients ?? 'tag');
  add(summary?.changed_in_old_system_rows, changedAppointmentsCopy, settings?.changed_appointments ?? 'update');
  add(summary?.past_not_started_rows, pastOutcomeCopy, settings?.past_not_started_outcome ?? 'completed');
  return out;
}
