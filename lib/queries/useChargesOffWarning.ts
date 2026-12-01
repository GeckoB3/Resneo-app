import { useQuery } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { keyScope, queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** The route the Today card reads (web R1122-CS1). */
export const CHARGES_OFF_WARNING_PATH = '/api/venue/charges-off-warning';

export interface ChargesOffWarningResponse {
  warning: { services: string[]; classes: string[]; events: string[] } | null;
  title: string | null;
  message: string | null;
}

/**
 * GET /api/venue/charges-off-warning (Bearer): while the business's Stripe account cannot take
 * charges, the paid services, classes and events clients cannot book online, with the web's words.
 * Null where the card must not show: nothing affected, a non-admin, or 404 from an older server.
 */
export function useChargesOffWarning(enabled = true) {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: [...queryKeys.all, 'charges-off-warning', keyScope(accessToken)] as const,
    enabled: enabled && isBackendConfigured() && accessToken !== null,
    staleTime: 60_000,
    queryFn: async (): Promise<{ title: string; message: string } | null> => {
      try {
        const body = await apiFetch<Partial<ChargesOffWarningResponse>>(CHARGES_OFF_WARNING_PATH, {
          accessToken: accessToken!,
        });
        if (!body?.warning || typeof body.title !== 'string' || typeof body.message !== 'string') return null;
        return { title: body.title, message: body.message };
      } catch (error) {
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return null;
        throw error;
      }
    },
  });
}
