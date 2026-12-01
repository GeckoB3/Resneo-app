import { useQueries } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { keyScope } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { billingKeys, type AppointmentsPlanPreview } from '@/lib/queries/useBillingStatus';

/**
 * Proration previews for moving to each other Appointments tier — mirrors the
 * web Plan tab, which fetches /api/venue/appointments-plan/preview for every
 * tier other than the current one as soon as the section renders.
 *
 * A failed preview resolves to `null` for that tier so the rest of the section
 * still renders. A refusal with a reason (400: a downgrade while the business has
 * more active calendars than the smaller plan includes) is kept in `refusals`, so
 * the card can say why, as the web does.
 */
export function useAppointmentsPlanPreviews(
  targetTiers: string[],
  enabled = true,
): {
  previews: Partial<Record<string, AppointmentsPlanPreview | null>>;
  refusals: Partial<Record<string, string>>;
} {
  const accessToken = useAccessToken();
  const queryEnabled = enabled && isBackendConfigured() && accessToken !== null;

  const results = useQueries({
    queries: targetTiers.map((tier) => ({
      queryKey: [...billingKeys.all, 'planPreview', keyScope(accessToken), tier] as const,
      enabled: queryEnabled,
      staleTime: 60_000,
      gcTime: 60_000,
      retry: false,
      queryFn: async (): Promise<{ preview: AppointmentsPlanPreview | null; refusal: string | null }> => {
        if (!accessToken) return { preview: null, refusal: null };
        try {
          const preview = await apiFetch<AppointmentsPlanPreview>('/api/venue/appointments-plan/preview', {
            accessToken,
            method: 'POST',
            body: JSON.stringify({ target_tier: tier }),
          });
          return { preview, refusal: null };
        } catch (e) {
          const refusal = e instanceof ApiError && e.status === 400 ? e.message : null;
          return { preview: null, refusal };
        }
      },
    })),
  });

  const previews: Partial<Record<string, AppointmentsPlanPreview | null>> = {};
  const refusals: Partial<Record<string, string>> = {};
  targetTiers.forEach((tier, i) => {
    const data = results[i]?.data;
    previews[tier] = data?.preview ?? null;
    if (data?.refusal) refusals[tier] = data.refusal;
  });
  return { previews, refusals };
}
