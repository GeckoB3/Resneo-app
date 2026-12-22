import { amountPence, cleanAmountText, pressPadKey, type PadKey } from '@/lib/pos/take-amount/amount-entry';

const press = (keys: string) => [...keys].reduce((text, k) => pressPadKey(text, (k === '<' ? 'back' : k) as PadKey), '');

describe('the number pad', () => {
  it('reads as people say it: 4, 5 is forty-five pounds, and pence come after the point', () => {
    expect(amountPence(press('45'))).toBe(4500);
    expect(amountPence(press('45.5'))).toBe(4550);
    expect(amountPence(press('7.05'))).toBe(705);
  });

  it('ignores a key that would not make an amount, and deletes the last one', () => {
    expect(press('45.505')).toBe('45.50');
    expect(press('4..5')).toBe('4.5');
    expect(press('0045')).toBe('45');
    expect(press('.5')).toBe('0.5');
    expect(press('45<')).toBe('4');
    expect(press('1234567')).toBe('12345');
  });

  it('has no amount until there is one above zero', () => {
    for (const text of ['', '0', '0.00', '.']) expect(amountPence(text)).toBeNull();
    expect(amountPence('.5')).toBe(50);
  });

  it('takes a pasted "£1,250.00" and refuses words', () => {
    expect(cleanAmountText('£1,250.00')).toBe('1250.00');
    expect(cleanAmountText('ten')).toBeNull();
    expect(cleanAmountText('-5')).toBeNull();
  });
});
