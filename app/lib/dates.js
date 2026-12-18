// Reading the many ways statements print dates. Dates are kept as "YYYY-MM-DD" strings.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const PATTERNS = [
  // 2024-03-05, 2024/03/05
  { re: /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/, read: (m) => ({ y: +m[1], a: +m[2], b: +m[3], order: 'ymd' }) },
  // 05/03/2024, 05-03-24, 5.3.2024
  { re: /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/, read: (m) => ({ y: year(m[3]), a: +m[1], b: +m[2], order: 'ambiguous' }) },
  // 05/03 (no year)
  { re: /^(\d{1,2})[/.](\d{1,2})$/, read: (m) => ({ y: null, a: +m[1], b: +m[2], order: 'ambiguous' }) },
  // 5 Mar 2024, 05-Mar-24, 5 March, 05MAR24
  { re: new RegExp(`^(\\d{1,2})[\\s\\-/.]?${MON}\\.?(?:[\\s\\-/.,]*(\\d{2}|\\d{4}))?$`, 'i'), read: (m) => ({ y: m[3] ? year(m[3]) : null, d: +m[1], mo: MONTHS[m[2].slice(0, 3).toLowerCase()] }) },
  // Mar 5, 2024, March 05 2024, Mar 5
  { re: new RegExp(`^${MON}\\.?[\\s\\-/.]?(\\d{1,2})(?:(?:st|nd|rd|th)?,?[\\s\\-/.]*(\\d{2}|\\d{4}))?$`, 'i'), read: (m) => ({ y: m[3] ? year(m[3]) : null, d: +m[2], mo: MONTHS[m[1].slice(0, 3).toLowerCase()] }) },
];

function year(s) { const n = +s; return s.length === 2 ? (n > 69 ? 1900 + n : 2000 + n) : n; }

/**
 * Try to read `text` as a date. Returns a "raw" date that may still be ambiguous
 * ({ y, a, b, order: 'ambiguous' } for 05/03/2024) or a clear one ({ y, mo, d }).
 * Returns null if it isn't a date.
 */
export function readDate(text) {
  const s = String(text).trim().replace(/\s+/g, ' ');
  if (s.length < 3 || s.length > 20) return null;
  for (const p of PATTERNS) {
    const m = s.match(p.re);
    if (!m) continue;
    const r = p.read(m);
    if (r.order === 'ymd') return valid({ y: r.y, mo: r.a, d: r.b });
    if (r.order === 'ambiguous') {
      if (r.a > 31 || r.b > 31 || (r.a > 12 && r.b > 12) || r.a < 1 || r.b < 1) return null;
      return { y: r.y, a: r.a, b: r.b, order: 'ambiguous' };
    }
    return valid(r);
  }
  return null;
}

function valid(r) {
  if (!r.mo || r.mo > 12 || !r.d || r.d > 31) return null;
  return r;
}

/**
 * Decide whether ambiguous dates are day-first (05/03 = 5 March) or month-first,
 * by looking at all of them together. `hint` is used when the data can't tell.
 */
export function guessOrder(raws, hint = 'dmy') {
  let dmy = false, mdy = false;
  for (const r of raws) {
    if (!r || r.order !== 'ambiguous') continue;
    if (r.a > 12) dmy = true;
    if (r.b > 12) mdy = true;
  }
  if (dmy && !mdy) return 'dmy';
  if (mdy && !dmy) return 'mdy';
  return hint;
}

/** Turn a raw date into "YYYY-MM-DD", using `order` for ambiguous ones and `fallbackYear` if there's no year. */
export function resolveDate(raw, order, fallbackYear) {
  if (!raw) return null;
  let { y, mo, d } = raw;
  if (raw.order === 'ambiguous') { [d, mo] = order === 'mdy' ? [raw.b, raw.a] : [raw.a, raw.b]; }
  if (!y) y = fallbackYear;
  if (!y || !mo || !d || mo > 12 || d > daysIn(y, mo)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

/** Days since 1970-01-01 for a "YYYY-MM-DD" string. */
export function dayNumber(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; }

/** Find the statement year(s) mentioned in free text, e.g. "Statement period 01 Dec 2023 to 31 Jan 2024". */
export function yearsInText(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(19[89]\d|20[0-9]\d)\b/g)) out.push(+m[1]);
  return out;
}
