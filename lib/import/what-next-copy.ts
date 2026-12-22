/**
 * The finished screen's What next (web review U9; mockup row 4). The web shows the same steps
 * (`src/lib/import/what-next-copy.ts`); change both together. No em-dashes.
 */

export interface WhatNextStep {
  /** The words, with the linked part first. */
  link: string | null;
  rest: string;
  /** Web path for the link. */
  webHref: string | null;
  /** Which app screen the link opens, where the app has one. */
  appTarget: 'diary' | 'services' | 'booking_page' | 'collective' | null;
}

export const WHAT_NEXT_STEPS: readonly WhatNextStep[] = [
  {
    link: 'Check your upcoming appointments in the diary',
    rest: ', starting with the next few days.',
    webHref: '/dashboard/calendar',
    appTarget: 'diary',
  },
  {
    link: 'Look over your services and staff',
    rest: ': their lengths, prices and processing time.',
    webHref: '/dashboard/appointment-services',
    appTarget: 'services',
  },
  {
    link: null,
    rest: 'Turn off online booking in your old system, so nobody books there by mistake.',
    webHref: null,
    appTarget: null,
  },
  {
    link: 'Set up your ResNeo booking page',
    rest: ' and share its link.',
    webHref: '/dashboard/settings?tab=booking-page',
    appTarget: 'booking_page',
  },
  { link: null, rest: 'Tell your clients where to book from now on.', webHref: null, appTarget: null },
];

/**
 * The steps for this business. A member of a live collective has no booking page of its own to set
 * up: its clients book on the shared page, which the host designs (setup status `collective_page`).
 * The services it just imported are not on that page either, until the host adds them (CO-5).
 */
export function whatNextSteps(
  collectivePage: { name: string; host_name?: string } | null | undefined,
): readonly WhatNextStep[] {
  if (!collectivePage) return WHAT_NEXT_STEPS;
  const suggest: WhatNextStep[] = collectivePage.host_name
    ? [
        {
          link: `Suggest your new services to ${collectivePage.host_name}`,
          rest: `, so clients can book them on the ${collectivePage.name} page.`,
          webHref: '/dashboard/collective',
          appTarget: 'collective',
        },
      ]
    : [];
  return WHAT_NEXT_STEPS.flatMap((step) => (step.appTarget === 'services' ? [step, ...suggest] : [step])).map((step) =>
    step.appTarget === 'booking_page'
      ? {
          ...step,
          link: `Check how you appear on the ${collectivePage.name} booking page`,
          rest: ', where your clients book with you now, and share its link.',
        }
      : step,
  );
}

export function remindersOffTitle(n: number): string {
  return `Reminders are off for the ${n.toLocaleString('en-GB')} upcoming ${n === 1 ? 'appointment' : 'appointments'}`;
}

export const REMINDERS_OFF_BODY =
  'Turn them on so those clients get their usual reminders. A reminder whose time has already passed is not sent.';

export function remindersOnLine(n: number): string {
  return n > 0
    ? `Reminders are on for ${n.toLocaleString('en-GB')} upcoming ${n === 1 ? 'appointment' : 'appointments'}.`
    : 'Reminders are on for this import.';
}

/** Beside the Undo line: the files go when it closes (web `import-retention.ts`, review B16). */
export const FILES_DELETED_NOTE =
  'We delete your uploaded files then too, so save the import report first if you want to keep it.';

/** "10 Dec, 14:05" for the undo line. */
export function undoUntilLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
