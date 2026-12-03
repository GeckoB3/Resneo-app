import { useRouter, type Href } from 'expo-router';

import { EmptyState } from '@/components/ui/EmptyState';
import { useVenueContext } from '@/providers/VenueProvider';

/** Where "Add a service" goes: the Services screen. */
export const ADD_SERVICE_ROUTE = '/manage/services' as Href;

export interface NoServicesCopy {
  title: string;
  message: string;
  /** Only for an admin, who can add services in the app. */
  actionLabel?: string;
}

/**
 * The booking form with no service to book, by role (AP-2, review 2 Dec 2026). It said "Add active
 * services and staff in the web dashboard", though an admin adds both in the app (Services, and
 * Calendar availability for calendars), and a team member cannot add them at all.
 */
export function noServicesCopy(role: string | null | undefined): NoServicesCopy {
  if (role === 'admin') {
    return {
      title: 'No services to book yet',
      message: 'Add a service and choose the calendars that offer it. Then you can book it here.',
      actionLabel: 'Add a service',
    };
  }
  return {
    title: 'No services to book yet',
    message: 'Ask your admin to add a service and link it to your calendar.',
  };
}

export function NoServicesEmptyState() {
  const router = useRouter();
  const { venue } = useVenueContext();
  const copy = noServicesCopy(venue?.current_user_role ?? null);
  return (
    <EmptyState
      {...copy}
      onAction={copy.actionLabel ? () => router.push(ADD_SERVICE_ROUTE) : undefined}
    />
  );
}
