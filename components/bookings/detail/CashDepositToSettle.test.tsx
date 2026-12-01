/**
 * The cash deposit question (web QA PAY-A-F17, R1125-F4): "Give back cash" asks first with the web's
 * words and only "Give back" records it; "Not yet" sends nothing; "Keep it" saves at once; "Decide
 * later" closes without a call. The booking screen's panel posts to the deposit route.
 *
 * jest hoists mock factories above imports, so every closed-over variable is prefixed `mock*`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

jest.mock('@/components/ui/ConfirmSheet', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ConfirmSheet: (p: {
      visible: boolean;
      title: string;
      message?: string;
      confirmLabel?: string;
      cancelLabel?: string;
      onConfirm: () => void;
      onClose: () => void;
    }): ReactNode =>
      p.visible
        ? React.createElement(
            View,
            null,
            React.createElement(Text, null, p.title),
            React.createElement(Text, null, p.message),
            React.createElement(Pressable, { onPress: p.onConfirm }, React.createElement(Text, null, p.confirmLabel)),
            React.createElement(Pressable, { onPress: p.onClose }, React.createElement(Text, null, p.cancelLabel)),
          )
        : null,
  };
});
const mockDepositMutate = jest.fn();
jest.mock('@/lib/queries/useBookingMutations', () => ({
  useBookingDeposit: () => ({ mutate: mockDepositMutate, isPending: false }),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => mockToast }));

import { CashDepositPanel } from '@/components/bookings/detail/CashDepositPanel';
import { CashDepositToSettleChoice, giveBackCashConfirm } from '@/components/bookings/detail/CashDepositToSettle';
import type { BookingDetail } from '@/types/booking-detail';

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(label));
  });
}

beforeEach(() => {
  mockDepositMutate.mockClear();
  mockToast.success.mockClear();
});

describe('CashDepositToSettleChoice', () => {
  async function renderChoice() {
    const calls = { giveBack: jest.fn(), keep: jest.fn(), later: jest.fn() };
    await render(
      <CashDepositToSettleChoice
        text="Ada paid the £10.00 deposit in cash. The booking is cancelled, so give the cash back or keep it."
        amountLabel="£10.00"
        confirm={giveBackCashConfirm({ guestName: 'Ada', amountLabel: '£10.00' })}
        onGiveBack={calls.giveBack}
        onKeep={calls.keep}
        onLater={calls.later}
      />,
    );
    return calls;
  }

  it('"Give back cash" asks first with the web words; "Not yet" sends nothing', async () => {
    const calls = await renderChoice();
    await press('Give back £10.00 cash');
    expect(screen.getByText('Give Ada their £10.00 deposit back in cash? It is recorded as refunded.')).toBeTruthy();
    expect(calls.giveBack).not.toHaveBeenCalled();
    await press('Not yet');
    expect(calls.giveBack).not.toHaveBeenCalled();
    expect(screen.queryByText('Give back £10.00')).toBeNull();
  });

  it('"Give back" after the question records it', async () => {
    const calls = await renderChoice();
    await press('Give back £10.00 cash');
    await press('Give back £10.00');
    expect(calls.giveBack).toHaveBeenCalledTimes(1);
  });

  it('"Keep it" saves at once; "Decide later" only closes', async () => {
    const calls = await renderChoice();
    await press('Keep it');
    expect(calls.keep).toHaveBeenCalledTimes(1);
    await press('Decide later');
    expect(calls.later).toHaveBeenCalledTimes(1);
    expect(calls.giveBack).not.toHaveBeenCalled();
  });

  it('on a partner booking the question names the business that gave it back', () => {
    expect(giveBackCashConfirm({ guestName: 'Ada', amountLabel: '£10.00', holderName: 'Birch Beauty' }).message).toBe(
      'Record that Birch Beauty gave the client their £10.00 deposit back in cash? It is recorded as refunded.',
    );
  });
});

describe('CashDepositPanel (the booking screen)', () => {
  const booking = { id: 'b1', status: 'Cancelled', deposit_status: 'Paid', deposit_amount_pence: 1000 } as BookingDetail;

  it('posts keep_deposit at once, and refund_cash only after the question', async () => {
    const later = jest.fn();
    await render(<CashDepositPanel booking={booking} guestName="Ada" onDecideLater={later} />);
    expect(screen.getByText('Ada paid the £10.00 deposit in cash. The booking is cancelled, so give the cash back or keep it.')).toBeTruthy();
    await press('Keep it');
    expect(mockDepositMutate).toHaveBeenCalledWith({ action: 'keep_deposit' }, expect.anything());
    mockDepositMutate.mockClear();
    await press('Give back £10.00 cash');
    expect(mockDepositMutate).not.toHaveBeenCalled();
    await press('Give back £10.00');
    expect(mockDepositMutate).toHaveBeenCalledWith({ action: 'refund_cash' }, expect.anything());
    await press('Decide later');
    expect(later).toHaveBeenCalled();
  });
});
