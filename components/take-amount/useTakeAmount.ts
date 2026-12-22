import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';

import { money } from '@/components/pos/parts';
import { ApiError } from '@/lib/api/client';
import { getStripePublishableKey } from '@/lib/env';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { newPaymentAttemptId } from '@/lib/payments/attempt-id';
import { isTerminalSdkAvailable } from '@/lib/payments/terminal-sdk';
import { keepsRequestId, posErrorMessage, posFetch, posPaths } from '@/lib/pos/api';
import { amountPence, cleanAmountText } from '@/lib/pos/take-amount/amount-entry';
import { TAKE_AMOUNT_COPY as copy } from '@/lib/pos/take-amount/copy';
import { settleHeldSale, voidHeldSale, type HeldSaleState } from '@/lib/pos/take-amount/held-sale';
import { queryKeys } from '@/lib/queries/keys';
import { useAccessToken } from '@/lib/queries/useAccessToken';
import { invalidateAfterSaleWrite } from '@/lib/queries/usePos';
import { useTakeAmountOptions } from '@/lib/queries/useTakeAmountOptions';
import { useToast } from '@/providers/ToastProvider';
import type { PosSale } from '@/types/pos';
import type { TakeAmountPayment, TakeAmountResponse } from '@/types/pos-take-amount';

/**
 * "Take an amount" (UX audit MO-2): the steps and the money rules behind `TakeAmountSheet`.
 *
 * The money is never recorded twice:
 * - One request id per amount. The server keys the sale and its payment on it, so the same press
 *   sent again finds the first one. It is kept while an answer is missing, and while a sale made
 *   for a card is still open, so cash after a failed card is paid on that same sale.
 * - A card needs an unpaid sale first (`held`). Giving up, changing the amount or closing settles it
 *   with the server and voids it, or says the card went through after all (`held-sale.ts`).
 * - `unsaved` is true while something is in flight or its answer is missing, and the sheet then asks
 *   before it closes.
 */

/**
 * Refused before the server looked at the money: signed out, not allowed, or asked too often. After
 * a lost answer that says nothing about the first try, which may still have been recorded.
 */
function refusedAtTheDoor(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 429].includes(error.status);
}

type Step = 'amount' | 'pay' | 'card' | 'checking' | 'taken';

/** The way of paying that is this phone taking a card; every other one is `cash` or a type's id. */
export const CARD_WAY = 'card';
export const CASH_WAY = 'cash';

export interface Taken {
  saleId: string;
  pence: number;
  how: string;
  byCard: boolean;
}

export function useTakeAmount(onClose: () => void) {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const optionsQ = useTakeAmountOptions();
  const options = optionsQ.data;

  const [step, setStep] = useState<Step>('amount');
  const [text, setText] = useState('');
  const [whatFor, setWhatFor] = useState('');
  const [way, setWay] = useState<string>(CASH_WAY);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The last answer never came, so the same press is sent again and nothing may change meanwhile. */
  const [unsure, setUnsure] = useState(false);
  const [taken, setTaken] = useState<Taken | null>(null);
  /** The unpaid sale a card is taken on. */
  const [held, setHeld] = useState<{ id: string; sale: PosSale | null } | null>(null);
  const [cardInFlight, setCardInFlight] = useState(false);

  const requestId = useRef<string | null>(null);
  /** An unpaid sale was asked for and the answer was lost: this finds it again, to void it. */
  const maybeMade = useRef<(() => Promise<TakeAmountResponse>) | null>(null);
  const flight = useRef<Promise<unknown> | null>(null);
  const closed = useRef(false);

  const pence = amountPence(text);
  const type = options?.payment_types.find((t) => t.id === way) ?? null;
  const tooMuch =
    options && pence && pence > options.max_amount_pence ? copy.tooMuch(money(options.max_amount_pence)) : null;
  const cardHere = options?.card_on_phone === true && isTerminalSdkAvailable() && Boolean(getStripePublishableKey());

  function post(payment: TakeAmountPayment | null): Promise<TakeAmountResponse> {
    if (!accessToken) return Promise.reject(new Error('Could not confirm you are signed in. Please try again.'));
    requestId.current ??= newPaymentAttemptId();
    const body = {
      client_request_id: requestId.current,
      amount_pence: pence,
      channel: 'app',
      ...(whatFor.trim() ? { description: whatFor.trim() } : {}),
      ...(payment ? { payment } : {}),
    };
    const send = () => posFetch<TakeAmountResponse>(posPaths.takeAmount, { accessToken, method: 'POST', body });
    if (!payment && !held) maybeMade.current = send;
    return send();
  }

  /** Clears an unpaid sale in the background, and says so if the card on it went through after all. */
  function giveUp(forPence: number) {
    if (!accessToken) return;
    const saleId = held?.id ?? null;
    const find = maybeMade.current;
    const waitFor = flight.current;
    maybeMade.current = null;
    if (!saleId && !find) return;
    void (async () => {
      await waitFor?.catch(() => undefined);
      const id = saleId ?? (await find!().then((r) => r.sale_id, () => null));
      if (!id) return;
      const outcome = await voidHeldSale({ accessToken, saleId: id });
      if (outcome === 'paid') {
        toast.info(way === CARD_WAY ? copy.wentThroughLate(money(forPence)) : copy.recorded(money(forPence)));
      }
      invalidateAfterSaleWrite(queryClient, { money: outcome === 'paid' });
    })();
  }

  function finish(next: Taken) {
    requestId.current = null;
    maybeMade.current = null;
    setHeld(null);
    setUnsure(false);
    setProblem(null);
    setTaken(next);
    setStep('taken');
    hapticSuccess();
    invalidateAfterSaleWrite(queryClient, { money: true });
  }

  function cardTaken() {
    if (held && pence) finish({ saleId: held.id, pence, how: copy.card, byCard: true });
  }

  /** What the server says about the sale a card was tried on. True when another way of paying is safe. */
  function applySettled(settled: HeldSaleState): boolean {
    if (settled.state === 'paid') {
      cardTaken();
      return false;
    }
    if (settled.state === 'gone') {
      setHeld(null);
      requestId.current = null;
    }
    return settled.state !== 'unknown';
  }

  // ── Amount ──

  /** Anything about the amount changed: it is a different request, and an earlier one is cleared. */
  function changed() {
    setProblem(null);
    if (requestId.current === null) return;
    giveUp(pence ?? 0);
    requestId.current = null;
  }

  function changeText(next: string) {
    const clean = cleanAmountText(next);
    if (clean === null || clean === text) return;
    changed();
    setText(clean);
  }

  function changeWhatFor(next: string) {
    changed();
    setWhatFor(next);
  }

  async function next() {
    if (!options || !pence || tooMuch || busy) return;
    if (!options.checkout_on) {
      setProblem(null);
      setStep('pay');
      return;
    }
    // With Checkout on, the sale opens with its payment choices showing, so every way of paying
    // Checkout has is there and nothing is built twice.
    setBusy(true);
    setProblem(null);
    try {
      const res = await post(null);
      if (res.sale) queryClient.setQueryData(queryKeys.pos.sale(accessToken, res.sale_id), res.sale);
      invalidateAfterSaleWrite(queryClient, { money: false });
      onClose();
      router.push(`/checkout/${res.sale_id}?pay=1` as Href);
    } catch (error) {
      refused(error, copy.loadError);
    } finally {
      setBusy(false);
    }
  }

  // ── How they paid ──

  /** A request with no payment in it failed: nothing was taken, whether or not it arrived. */
  function refused(error: unknown, lost: string) {
    hapticWarning();
    const mayExist = keepsRequestId(error);
    if (!mayExist) {
      requestId.current = null;
      maybeMade.current = null;
    }
    setProblem(mayExist ? lost : posErrorMessage(error, copy.loadError));
  }

  function chooseWay(id: string) {
    setWay(id);
    setProblem(null);
  }

  async function record() {
    if (!pence || busy) return;
    if (way === CARD_WAY) return startCard();
    if (type?.requires_reference && !reference.trim()) {
      setProblem(copy.referenceMissing);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const sending = post(
        type
          ? { method: 'external', payment_type_id: type.id, ...(reference.trim() ? { reference: reference.trim() } : {}) }
          : { method: 'cash' },
      );
      flight.current = sending;
      const res = await sending;
      // Closed while it was being sent: say what became of it.
      if (closed.current && !held) toast.success(copy.recorded(money(pence)));
      finish({ saleId: res.sale_id, pence, how: type?.name ?? copy.cash, byCard: false });
    } catch (error) {
      hapticWarning();
      const lost = keepsRequestId(error);
      const stillUnsure = lost || (unsure && refusedAtTheDoor(error));
      setUnsure(stillUnsure);
      setProblem(lost ? copy.lost : posErrorMessage(error, copy.loadError));
      if (stillUnsure) return;
      if (!held) {
        giveUp(pence);
        requestId.current = null;
      }
      // A card was tried on this sale first: the refusal may be because it went through.
      else if (accessToken) applySettled(await settleHeldSale({ accessToken, saleId: held.id }));
    } finally {
      flight.current = null;
      setBusy(false);
    }
  }

  async function startCard() {
    if (held) {
      setProblem(null);
      setStep('card');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await post(null);
      maybeMade.current = null;
      setHeld({ id: res.sale_id, sale: res.sale });
      setStep('card');
    } catch (error) {
      refused(error, copy.cardNotStarted);
    } finally {
      setBusy(false);
    }
  }

  function trackCard(promise: Promise<unknown> | null) {
    flight.current = promise;
    setCardInFlight(promise !== null);
  }

  /** The server says the card did not take the money (or was made to say so): choose another way. */
  function cardNotTaken(settled: HeldSaleState) {
    const safe = applySettled(settled);
    if (settled.state === 'paid') return;
    setProblem(safe ? copy.notCard : copy.stillChecking);
    if (!safe) return;
    setHeld((h) => (h ? { ...h, sale: null } : h));
    setStep('pay');
  }

  /** "It didn't go through": Stripe is asked, and a payment that is still waiting is ended. */
  async function endCheck() {
    if (!held || !accessToken || busy) return;
    setBusy(true);
    setProblem(null);
    const settled = await settleHeldSale({ accessToken, saleId: held.id });
    setBusy(false);
    cardNotTaken(settled);
  }

  async function changeAmount() {
    if (held && accessToken) {
      setBusy(true);
      setProblem(null);
      const outcome = await voidHeldSale({ accessToken, saleId: held.id });
      setBusy(false);
      if (outcome === 'paid') return cardTaken();
      if (outcome === 'unknown') return setProblem(copy.notCleared);
      setHeld(null);
      requestId.current = null;
    }
    setProblem(null);
    setStep('amount');
  }

  function another() {
    setTaken(null);
    setStep('amount');
    setText('');
    setWhatFor('');
    setWay(CASH_WAY);
    setReference('');
  }

  function close() {
    closed.current = true;
    giveUp(pence ?? 0);
    onClose();
  }

  return {
    optionsQ,
    options,
    step,
    text,
    pence,
    whatFor,
    way,
    type,
    reference,
    setReference,
    busy,
    problem,
    unsure,
    taken,
    held,
    tooMuch,
    cardHere,
    /** Closing now could lose track of money: ask first. */
    unsaved: unsure || cardInFlight || step === 'checking' || (busy && step === 'pay'),
    changeText,
    changeWhatFor,
    next,
    chooseWay,
    record,
    trackCard,
    cardTaken,
    cardUnsure: () => setStep('checking'),
    /** A try moves the sale on, so the next card reads it again rather than use the copy kept here. */
    cardBack: () => {
      setHeld((h) => (h ? { ...h, sale: null } : h));
      setStep('pay');
    },
    cardNotTaken,
    endCheck,
    changeAmount,
    another,
    close,
  };
}

export type TakeAmount = ReturnType<typeof useTakeAmount>;
