import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/**
 * The fields the app sends to `PATCH /api/venue/onboarding` (admin only): the currency, which can
 * change until set-up is finished, and finishing set-up itself ("Go live", AP-1). The server
 * refuses with a sentence the app shows as it is: PLAT-27 when no calendar is active, the
 * collective lock on the currency, or a finished business changing its currency.
 */
export type VenueOnboardingPatch = { currency: 'GBP' | 'EUR' } | { onboarding_completed: true };

export function useUpdateVenueOnboarding() {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (patch: VenueOnboardingPatch): Promise<unknown> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<unknown>('/api/venue/onboarding', {
        accessToken,
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    },
    onSuccess: () => {
      // The setup status (under dashboard) and the venue (currency, onboarding) both change.
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.venue.all() });
    },
  });
}
