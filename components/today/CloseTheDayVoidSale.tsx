import { useEffect, useRef } from 'react';

import { VoidSheet, type Send } from '@/components/pos/SaleSheets';
import { pendingCardPayment } from '@/lib/pos/sale-math';
import { usePosBootstrap, usePosSale, useSaleWrite } from '@/lib/queries/usePos';

/**
 * "Void" on an open sale in Close the day: loads the sale and opens Checkout's own Void sheet for
 * it (the same reasons, words and write as the sale screen's Void sale). A sale that can no longer
 * be voided from here (money taken on it, a card payment under way, already finished) is handed
 * back through `onUnavailable`, and the card opens the sale instead.
 */
export function CloseTheDayVoidSale({
  saleId,
  onVoided,
  onUnavailable,
  onClose,
}: {
  saleId: string;
  onVoided: () => void;
  onUnavailable: () => void;
  onClose: () => void;
}) {
  const saleQ = usePosSale(saleId);
  const boot = usePosBootstrap();
  const write = useSaleWrite(saleId);
  const voided = useRef(false);
  const sale = saleQ.data ?? null;

  const voidable =
    sale !== null &&
    sale.status === 'open' &&
    !sale.payments.some((p) => p.is_money && p.status === 'succeeded') &&
    !pendingCardPayment(sale);

  useEffect(() => {
    if (saleQ.isError || (sale !== null && !voidable)) onUnavailable();
  }, [saleQ.isError, sale, voidable, onUnavailable]);

  if (!sale || !voidable || !boot.data) return null;

  const send: Send = async (input) => {
    const result = await write.mutateAsync(input);
    voided.current = true;
    return result;
  };

  return (
    <VoidSheet
      visible
      sale={sale}
      bootstrap={boot.data}
      send={send}
      onClose={() => {
        if (voided.current) onVoided();
        else onClose();
      }}
    />
  );
}
