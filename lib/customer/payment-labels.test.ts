import { paymentPurposeLabel, paymentStatusLabel } from '@/lib/customer/payment-labels';

describe('payment labels', () => {
  it('says when a payment was refunded or failed, and nothing for a plain success', () => {
    expect(paymentStatusLabel('succeeded')).toBeNull();
    expect(paymentStatusLabel('refunded')).toBe('Refunded');
    expect(paymentStatusLabel('failed')).toBe('Failed');
  });
  it('puts the purpose in words', () => {
    expect(paymentPurposeLabel('card_hold_charge')).toBe('Card hold charge');
    expect(paymentPurposeLabel(null)).toBeNull();
  });
});
