// GENERATED from the web's src/lib/money/format-money.ts by `npm run copy:shared` in the web repo.
// Do not edit by hand: change the web file and run the script, which also updates format-money.sha256
// here, which format-money.sync.test.ts checks.
// ---- copied from the web below this line ----
/**
 * One money formatter for the web and the app (Docs/codebase-health-plan.md §2.4).
 *
 * Import-free and hand-written, with no Intl, so Node, browsers and Hermes print the same text for
 * the same pence: "£1,250.00", "-£3.40", "€12". Every other money formatter in the codebase is a thin
 * wrapper over this one. Keep this file free of imports: it is copied to the app as it stands.
 *
 * Rules:
 * - Amounts are integer pence (or cents); a fraction of a penny is rounded, half away from zero.
 * - Any code other than `EUR` (any case, spaces ignored) is pounds, ResNeo's home currency.
 * - -0 and anything that rounds to zero print as "£0.00", never "-£0.00".
 * - A negative reads "-£3.40": the sign goes before the symbol.
 * - A value that is not a finite number has no honest text: {@link formatMoneyOrNull} gives null.
 */

export type MoneyCurrency = 'GBP' | 'EUR';

/** The currency an amount is shown in: `EUR` (any case) is euros, anything else pounds. */
export function moneyCurrency(code: string | null | undefined): MoneyCurrency {
  return String(code ?? '')
    .trim()
    .toUpperCase() === 'EUR'
    ? 'EUR'
    : 'GBP';
}

export interface FormatMoneyOptions {
  /** `'always'` (default) prints pence ("£12.00"); `'when_needed'` drops ".00" from whole amounts ("£12"). */
  decimals?: 'always' | 'when_needed';
  /** `'auto'` (default) marks negatives only; `'always'` also marks positives "+£3.40"; `'never'` prints the size alone. */
  sign?: 'auto' | 'always' | 'never';
  /** Thousands separators, "£1,250.00" (default on). */
  grouping?: boolean;
  /** Said instead of an amount of zero, e.g. "Free". */
  zero?: string;
}

const SYMBOL: Record<MoneyCurrency, string> = { GBP: '£', EUR: '€' };

function groupThousands(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return out;
}

/**
 * Pence as money text in the given currency. A value that is not a finite number prints as zero;
 * use {@link formatMoneyOrNull} where that can happen.
 */
export function formatMoney(pence: number, currency: string | null | undefined, opts?: FormatMoneyOptions): string {
  const value = typeof pence === 'number' && Number.isFinite(pence) ? pence : 0;
  const negative = value < 0;
  const abs = Math.round(Math.abs(value));
  if (abs === 0 && opts?.zero !== undefined) return opts.zero;

  const whole = Math.floor(abs / 100);
  const part = abs % 100;
  const wholeText = opts?.grouping === false ? String(whole) : groupThousands(String(whole));
  const decimals = opts?.decimals ?? 'always';
  const amount =
    decimals === 'when_needed' && part === 0 ? wholeText : `${wholeText}.${part < 10 ? '0' : ''}${part}`;

  const sign = opts?.sign ?? 'auto';
  let prefix = '';
  if (abs > 0 && sign !== 'never') {
    if (negative) prefix = '-';
    else if (sign === 'always') prefix = '+';
  }
  return `${prefix}${SYMBOL[moneyCurrency(currency)]}${amount}`;
}

/** {@link formatMoney}, or null for a missing amount or one that is not a finite number. */
export function formatMoneyOrNull(
  pence: number | null | undefined,
  currency: string | null | undefined,
  opts?: FormatMoneyOptions,
): string | null {
  if (pence == null || typeof pence !== 'number' || !Number.isFinite(pence)) return null;
  return formatMoney(pence, currency, opts);
}

/**
 * Text with an `{amount}` placeholder, filled with its pence in the currency ("{amount} due" to
 * "£25.00 due"). Text without the placeholder, or with no amount to put in it, comes back without
 * the placeholder.
 */
export function fillMoney(t: { text: string; pence: number | null }, currency: string | null | undefined): string {
  if (!t.text.includes('{amount}')) return t.text;
  const amount = formatMoneyOrNull(t.pence, currency) ?? '';
  return t.text.split('{amount}').join(amount).replace(/\s{2,}/g, ' ').trim();
}
