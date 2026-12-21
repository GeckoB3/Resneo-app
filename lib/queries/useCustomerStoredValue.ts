import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { isBackendConfigured } from '@/lib/env';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';

/** One gift voucher the customer bought. Never a code: its last four characters at most. */
export interface CustomerVoucher {
  id: string;
  code_last4: string | null;
  initial_pence: number;
  balance_pence: number;
  status: 'active' | 'scheduled' | 'used_up' | 'expired' | 'on_hold';
  expires_at: string | null;
  recipient_name: string | null;
  send_at: string | null;
  /** The voucher's page on the website, as a site path. */
  view_path: string | null;
}

export interface CustomerStoredValueVenue {
  venue_id: string;
  venue_name: string;
  currency: string;
  credit_pence: number;
  vouchers: CustomerVoucher[];
}

/** Gift vouchers and account credit, per business (`GET /api/v1/me/stored-value`). */
export function useCustomerStoredValue() {
  const accessToken = useAccessToken();
  return useQuery({
    queryKey: queryKeys.customer.storedValue(accessToken),
    enabled: isBackendConfigured() && accessToken !== null,
    queryFn: async (): Promise<{ venues: CustomerStoredValueVenue[] }> => {
      if (!accessToken) throw new Error('Missing access token');
      const body = await apiFetch<{ venues?: CustomerStoredValueVenue[] } | null>('/api/v1/me/stored-value', { accessToken });
      return { venues: Array.isArray(body?.venues) ? body.venues : [] };
    },
  });
}
