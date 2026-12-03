import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';

import { useSetupStatus, type SetupStatus } from '@/lib/queries/useSetupStatus';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useVenueContext } from '@/providers/VenueProvider';

/** Today, where the checklist and Go live are. */
export const TODAY_ROUTE = '/today' as Href;

/**
 * Admins whose business has not finished set-up open on Today, not Calendar (AP-6, first-run part,
 * review 2 Dec 2026). Calendar is empty for a new business, and the checklist and the Go live card
 * were only on Today, behind an unlabelled icon. Everyone else, and every business once set-up is
 * finished, still opens on Calendar.
 *
 * Only from Calendar itself (`/`, the tabs' index route): a notification or link that opened
 * another screen is left alone.
 */
export function shouldOpenToday(
  status: Pick<SetupStatus, 'is_admin' | 'onboarding_completed'> | undefined,
  pathname: string,
): boolean {
  return status?.is_admin === true && status.onboarding_completed === false && pathname === '/';
}

/**
 * Venues already decided in this launch. Once per launch and venue, so going back to Calendar
 * stays there, while signing in to another business (or switching site) decides again.
 */
const decidedVenues = new Set<string>();

export function useOpenTodayUntilSetUp(): void {
  const router = useRouter();
  const pathname = usePathname();
  const { venue } = useVenueContext();
  const venueId = venue?.id ?? null;
  const isAdmin = useStaffMe().data?.staff?.role === 'admin';
  const status = useSetupStatus(isAdmin).data;

  useEffect(() => {
    if (!venueId || !status || decidedVenues.has(venueId)) return;
    decidedVenues.add(venueId);
    if (shouldOpenToday(status, pathname)) router.push(TODAY_ROUTE);
  }, [venueId, status, pathname, router]);
}

/** Test seam. */
export function __resetOpenTodayForTests(): void {
  decidedVenues.clear();
}
