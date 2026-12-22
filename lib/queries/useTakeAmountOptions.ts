import { useQuery } from '@tanstack/react-query';

import { posFetch, posPaths } from '@/lib/pos/api';
import { queryKeys } from '@/lib/queries/keys';
import { usePosGate } from '@/lib/queries/usePos';
import type { TakeAmountOptions } from '@/types/pos-take-amount';

/**
 * What "Take an amount" offers here (`GET /api/venue/pos/take-amount`, UX audit MO-2). Asked only
 * once the sheet is open, which needs the server's `can_take_amount`, so a business that cannot take
 * an amount never sends it. Works with Checkout off, hence `reports`.
 */
export function useTakeAmountOptions() {
  const { accessToken, enabled } = usePosGate(true, { reports: true });
  return useQuery({
    queryKey: queryKeys.pos.takeAmount(accessToken),
    enabled,
    queryFn: () => posFetch<TakeAmountOptions>(posPaths.takeAmount, { accessToken: accessToken! }),
  });
}
