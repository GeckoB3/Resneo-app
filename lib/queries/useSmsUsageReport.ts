import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import type { SmsUsageReport } from '@/types/reports';

const PATH = '/api/venue/reports/sms-usage';

/**
 * GET /api/venue/reports/sms-usage (web 2026-12-04, admin only): every text sent in the range and
 * the segments it used, with totals, a chart, a table by type and a page of the list. `query` is
 * the resolved query string (`smsUsageQuery` + `smsUsagePageQuery` in lib/reports/sms-usage-report.ts),
 * so it is the key, and the previous answer stays on screen while the next loads.
 */
export function useSmsUsageReport(query: string, enabled = true) {
  const accessToken = useAccessToken();
  const queryEnabled = enabled && isBackendConfigured() && accessToken !== null;

  return useQuery({
    queryKey: queryKeys.reports.smsUsage(accessToken, query),
    enabled: queryEnabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<SmsUsageReport> => {
      if (!accessToken) throw new Error('Missing access token');
      return apiFetch<SmsUsageReport>(`${PATH}?${query}`, { accessToken });
    },
  });
}

/** Every matching text (up to 5,000) for the CSV: the same query with `export=1`. */
export function useSmsUsageExport() {
  const accessToken = useAccessToken();
  return async (query: string): Promise<SmsUsageReport> => {
    if (!accessToken) throw new Error('Missing access token');
    const p = new URLSearchParams(query);
    p.delete('page');
    p.set('export', '1');
    return apiFetch<SmsUsageReport>(`${PATH}?${p.toString()}`, { accessToken });
  };
}
