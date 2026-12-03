import { usePosT } from '@/components/pos/parts';
import { useOpenCheckout } from '@/components/pos/useOpenCheckout';
import { Button } from '@/components/ui/Button';
import { ACTION_COLORS } from '@/lib/booking/booking-action-colors';
import { useIsOffline } from '@/lib/network/useIsOffline';
import { canPos } from '@/lib/pos/pos-enabled';
import { usePosBootstrap } from '@/lib/queries/usePos';

/**
 * "Check out" on the booking detail (UX spec §13.3, `bk.checkout`): opens the sale the booking is
 * on, or starts one from the booking with the rest of its visit. Rendered only at POS venues; the
 * booking detail decides that (`isPosEnabled`). Hidden for a login that can start no sale.
 */
export function PosCheckoutButton({
  bookingId,
  onOpened,
  size = 'sm',
}: {
  bookingId: string;
  onOpened?: () => void;
  /** `lg` in the booking sheet's primary bar (DD-16); `sm` in the actions card. */
  size?: 'sm' | 'lg';
}) {
  const t = usePosT();
  const boot = usePosBootstrap();
  const { open, openingKey } = useOpenCheckout();
  // Offline (AP-7): opening a sale needs the server. React Query holds the request until the phone
  // reconnects, so the button spun and the sale then opened by itself (found on a phone, 3 Dec 2026).
  const offline = useIsOffline();
  if (boot.data && !canPos(boot.data, 'create_sale')) return null;
  const opening = openingKey === bookingId;
  return (
    <Button
      label={opening ? t('bk.checkout.opening') : t('bk.checkout')}
      variant="secondary"
      // Navy, as "Take payment" is at venues without POS: a money action.
      customColors={ACTION_COLORS.payment}
      size={size}
      fullWidth
      loading={opening}
      disabled={offline && !opening}
      onPress={() => void open({ bookingId }, { onOpened })}
    />
  );
}
