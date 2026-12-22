import { posFinishingOpen } from '@/lib/pos/pos-enabled';
import { usePosEnabled, usePosReportAccess } from '@/lib/queries/usePos';
import { useStaffMe } from '@/lib/queries/useStaffMe';
import { useVenueContext } from '@/providers/VenueProvider';

/**
 * Past sales while Checkout is off, read only and with refunds, for admins (POS Part 5, section
 * 7.2): at a business that has had Checkout, and at one that has never had it but has used "Take an
 * amount" (UX audit MO-2), which only the server can say (`has_amount_sales`).
 */
export function useSalesHistory(): { history: boolean; loading: boolean; hadCheckout: boolean } {
  const posEnabled = usePosEnabled();
  const { venue } = useVenueContext();
  const me = useStaffMe();
  const isAdmin = (me.data?.staff?.role ?? venue?.current_user_role) === 'admin';
  const hadCheckout = posFinishingOpen(venue);
  const ask = Boolean(venue) && !posEnabled && isAdmin && !hadCheckout;
  const access = usePosReportAccess({ enabled: ask });
  return {
    history: !posEnabled && isAdmin && (hadCheckout || access.data?.has_amount_sales === true),
    // "No" may be from before the first amount was taken ("See this sale" follows it at once), so it
    // counts only once it has been asked again.
    loading: ask && access.data?.has_amount_sales !== true && (access.isLoading || access.isFetching),
    hadCheckout,
  };
}
