/**
 * The booking screen's cash deposit question (web QA PAY-A-F17, `ExpandedBookingContent`): a
 * cancelled booking still holding a deposit paid in cash. "Give back cash" (asks first) records it
 * as given back, "Keep it" as kept, on `POST /api/venue/bookings/[id]/deposit`; "Decide later"
 * hides it until the booking is opened again. The same words and toasts as the web.
 */
import { CashDepositToSettleChoice, cashDepositToSettleText, giveBackCashConfirm } from '@/components/bookings/detail/CashDepositToSettle';
import { ApiError } from '@/lib/api/client';
import { formatPence } from '@/lib/format';
import { useBookingDeposit } from '@/lib/queries/useBookingMutations';
import { useToast } from '@/providers/ToastProvider';
import type { BookingDetail } from '@/types/booking-detail';

export function CashDepositPanel({
  booking,
  guestName,
  onDecideLater,
}: {
  booking: BookingDetail;
  guestName: string;
  onDecideLater: () => void;
}) {
  const toast = useToast();
  const deposit = useBookingDeposit(booking.id);
  const pence = booking.cash_deposit_to_settle?.amount_pence ?? booking.deposit_amount_pence ?? null;
  const amount = pence != null && pence > 0 ? formatPence(pence, booking.cash_deposit_to_settle?.currency ?? null) : null;

  const settle = (action: 'refund_cash' | 'keep_deposit') =>
    deposit.mutate(
      { action },
      {
        onSuccess: () =>
          toast.success(
            action === 'refund_cash'
              ? `${amount ? `${amount} ` : 'The '}cash deposit given back to ${guestName}.`
              : `${amount ? `The ${amount}` : 'The'} deposit is kept.`,
          ),
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Deposit action failed'),
      },
    );

  return (
    <CashDepositToSettleChoice
      text={cashDepositToSettleText({ guestName, amountLabel: amount })}
      amountLabel={amount}
      confirm={giveBackCashConfirm({ guestName, amountLabel: amount })}
      loading={deposit.isPending}
      onGiveBack={() => settle('refund_cash')}
      onKeep={() => settle('keep_deposit')}
      onLater={onDecideLater}
    />
  );
}
