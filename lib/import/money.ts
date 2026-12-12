/**
 * The web importer's price reader (`src/lib/import/normalize.ts` `parseCurrencyPence`), copied whole so
 * a price typed in the app means what it means on the web and in a file (web review A17, P2).
 */

/**
 * An amount as a file writes it, in the minor unit. `currency` is the business's: in euro, a single
 * dot with exactly three digits after it groups thousands ("1.200" is 1,200), as those files write
 * it; elsewhere it is read as it stands.
 */
export function parseCurrencyPence(raw: string | null | undefined, currency?: string | null): number | null {
  let t = raw?.trim();
  if (!t) return null;
  // Accounting negatives "(12.50)", currency codes ("GBP 45.00", "EUR 12,50") and Booksy's
  // "starts at" mark ("£25.00+") (review A17).
  const negative = /^\(.*\)$/.test(t) || /^-/.test(t);
  t = t.replace(/^\((.*)\)$/, '$1').replace(/^-/, '').replace(/\b(?:GBP|EUR|USD|AUD|CAD|NZD)\b/gi, '').replace(/\+$/, '');
  const cleaned = t.replace(/[£$€\s]/g, '');
  if (!cleaned || !/^[\d.,]+$/.test(cleaned)) return null;

  // Decide which of '.' / ',' is the decimal separator so European formats
  // ("1.234,56", "12,50") parse to the right VALUE rather than a wrong one.
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // "1.234,56" — dots are thousands, last comma is the decimal point.
      const noDots = cleaned.replace(/\./g, '');
      const li = noDots.lastIndexOf(',');
      normalized = `${noDots.slice(0, li).replace(/,/g, '')}.${noDots.slice(li + 1)}`;
    } else {
      // "1,234.56" — commas are thousands.
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const digitsAfter = cleaned.length - lastComma - 1;
    const single = cleaned.indexOf(',') === lastComma;
    normalized =
      single && digitsAfter === 2
        ? cleaned.replace(',', '.') // "12,50" decimal comma
        : cleaned.replace(/,/g, ''); // "1,234" / "1,234,567" thousands
  } else if (currency?.toUpperCase() === 'EUR' && /^[1-9]\d{0,2}\.\d{3}$/.test(cleaned)) {
    normalized = cleaned.replace('.', '');
  } else if (lastDot > -1 && cleaned.indexOf('.') !== lastDot) {
    // "1.234.567" — multiple dots are thousands grouping.
    normalized = cleaned.replace(/\./g, '');
  }

  const n = Number.parseFloat(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) * (negative ? -1 : 1);
}
