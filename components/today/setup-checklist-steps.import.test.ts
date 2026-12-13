/**
 * The setup checklist's "Import your clients and appointments" prompt opens the in-app import
 * wizard (`/import`), the same place as the More tab's "Import contacts", not the web dashboard.
 */
import { isStepComplete, POST_ONBOARDING_SETUP_STEPS } from '@/components/today/setup-checklist-steps';
import type { SetupStatus } from '@/lib/queries/useSetupStatus';

describe('setup checklist: import step', () => {
  const step = POST_ONBOARDING_SETUP_STEPS.find((s) => s.key === 'import_bookings_customers');

  it('is an in-app route to the import wizard', () => {
    expect(step).toBeTruthy();
    expect(step?.route).toBe('/import');
    expect(step?.webPath).toBeUndefined();
  });

  it('ticks once an import has finished, or goes with Not now, not when it is opened', () => {
    expect(step?.completeOnClick).toBeUndefined();
    expect(isStepComplete({} as SetupStatus, step!)).toBe(false);
    expect(isStepComplete({ import_bookings_customers: true } as SetupStatus, step!)).toBe(true);
    expect(isStepComplete({} as SetupStatus, step!, undefined, new Set(['import_bookings_customers']))).toBe(true);
  });
});
