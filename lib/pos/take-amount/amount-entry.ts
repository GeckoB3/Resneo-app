import { parseMoneyInput } from '@/lib/pos/sale-math';

/** The number pad, in reading order. */
export const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;
export type PadKey = (typeof PAD_KEYS)[number];

/** Pounds, at most: five figures is past any limit a business can set. */
const MAX_WHOLE_DIGITS = 5;

/**
 * The amount as text, after one key. It reads the way people say it: 4, 5 is forty-five pounds, and
 * the pence come after the point. A key that would not make an amount changes nothing.
 */
export function pressPadKey(text: string, key: PadKey): string {
  if (key === 'back') return text.slice(0, -1);
  if (key === '.') return text.includes('.') ? text : `${text || '0'}.`;
  if (text === '0') return key;
  return cleanAmountText(text + key) ?? text;
}

/** What was typed or pasted, if it could still become an amount; null when it could not. */
export function cleanAmountText(raw: string): string | null {
  const text = raw.replace(/[£€,\s]/g, '');
  return new RegExp(`^\\d{0,${MAX_WHOLE_DIGITS}}(\\.\\d{0,2})?$`).test(text) ? text : null;
}

/** Pence, or null while there is no amount above zero. */
export function amountPence(text: string): number | null {
  const pence = parseMoneyInput(text.startsWith('.') ? `0${text}` : text);
  return pence && pence > 0 ? pence : null;
}
