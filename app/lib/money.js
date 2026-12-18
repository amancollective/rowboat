// Reading and writing money amounts as they appear on statements.
// Amounts are kept as whole cents (integers) so additions never drift.

const CURRENCY = /[$£€₹¥]|\b(?:USD|GBP|EUR|INR|AUD|CAD|NZD|SGD|ZAR|AED|CHF)\b/gi;

/**
 * Read a money amount like "1,234.56", "(45.00)", "-12.30", "45.00 CR", "1.234,56" or "₹ 2,50,000.00".
 * Returns { cents, sign, marker } or null when the text isn't an amount.
 * `sign` is -1 for amounts shown as negative, +1 for positive, 0 when there's no sign.
 * `marker` is 'CR' or 'DR' when the statement labels the amount.
 */
export function parseAmount(text, { decimal = 'auto' } = {}) {
  if (text == null) return null;
  let s = String(text).trim();
  if (!s) return null;
  let sign = 0, marker = null;
  const m = s.match(/(?:\s+|(?<=[\d.)]))(CR|DR|Cr|Dr|cr|dr|C|D)\.?$/);
  if (m && /\d/.test(s.slice(0, m.index))) { marker = m[1][0].toUpperCase() === 'C' ? 'CR' : 'DR'; s = s.slice(0, m.index).trim(); }
  s = s.replace(CURRENCY, '').replace(/\s+/g, '');
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (s.startsWith('-') || s.startsWith('−')) { sign = -1; s = s.slice(1); }
  else if (s.endsWith('-')) { sign = -1; s = s.slice(0, -1); }
  else if (s.startsWith('+')) { sign = 1; s = s.slice(1); }
  s = s.replace(CURRENCY, '');
  if (!/^\d[\d.,' ]*$/.test(s)) return null;

  // Work out which mark is the decimal point.
  let dec = decimal;
  if (dec === 'auto') {
    const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
    if (lastDot > -1 && lastComma > -1) dec = lastDot > lastComma ? '.' : ',';
    else if (lastComma > -1) dec = /^\d+,\d{2}$/.test(s) ? ',' : '.';
    else dec = '.';
  }
  const group = dec === '.' ? /[,' ]/g : /[.' ]/g;
  let clean = s.replace(group, '');
  if (dec === ',') clean = clean.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isFinite(cents)) return null;
  return { cents, sign, marker };
}

/** True when `text` looks like an amount with two decimal places, the way statements print them. */
export function looksLikeAmount(text) {
  const s = String(text).trim();
  if (!/\d[.,]\d{2}\b/.test(s)) return false;
  return parseAmount(s) !== null;
}

/** Cents to a plain number string with two decimals, e.g. -123456 -> "-1234.56". */
export function centsToString(cents) {
  const neg = cents < 0, a = Math.abs(cents);
  return (neg ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

/** Cents to a display string with thousands separators, e.g. 123456 -> "1,234.56". */
export function formatCents(cents) {
  const neg = cents < 0, a = Math.abs(cents);
  const whole = Math.floor(a / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '−' : '') + whole + '.' + String(a % 100).padStart(2, '0');
}
