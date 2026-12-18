// Reading statement files that are already data (CSV, OFX/QFX, QIF) and writing the results (CSV, Excel, OFX).

import { parseAmount, centsToString } from './money.js';
import { readDate, guessOrder, resolveDate } from './dates.js';
import { writeXlsx } from './xlsx.js';

// ---------- CSV ----------

/** Split CSV text into rows of cells. Handles quotes, doubled quotes, new lines in quotes, and ; or tab separators. */
export function parseCsv(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t', '|'].map((s) => [s, countOutsideQuotes(firstLine, s)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
function countOutsideQuotes(line, sep) { let n = 0, q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === sep && !q) n++; } return n; }

const H = {
  date: /^(date|transaction date|posting date|posted date|booking date|value date|trans\.? date|txn date|date posted)$/i,
  description: /^(description|details|transaction details|narrative|narration|memo|payee|name|particulars|reference|transaction description|merchant)$/i,
  debit: /^(debit|debits|withdrawal|withdrawals|paid out|money out|debit amount|out|amount debited)$/i,
  credit: /^(credit|credits|deposit|deposits|paid in|money in|credit amount|in|amount credited)$/i,
  amount: /^(amount|transaction amount|value|amount \(.+\))$/i,
  balance: /^(balance|running balance|closing balance)$/i,
};

/** Read a CSV export from a bank into rows. */
export function rowsFromCsv(text, opts = {}) {
  const table = parseCsv(text);
  let hi = table.findIndex((r) => r.some((c) => H.date.test(c.trim())) && r.some((c) => H.amount.test(c.trim()) || H.debit.test(c.trim()) || H.credit.test(c.trim())));
  if (hi < 0) throw new Error('I couldn\'t find the column names (like Date and Amount) in this CSV file.');
  const head = table[hi].map((c) => c.trim());
  const col = {};
  for (const [k, re] of Object.entries(H)) { const i = head.findIndex((c) => re.test(c)); if (i >= 0) col[k] = i; }
  const body = table.slice(hi + 1);
  const raws = body.map((r) => readDate(r[col.date] || ''));
  const order = opts.dateOrder && opts.dateOrder !== 'auto' ? opts.dateOrder : guessOrder(raws, opts.hint || 'dmy');
  const rows = [];
  body.forEach((r, i) => {
    const date = resolveDate(raws[i], order, new Date().getFullYear());
    if (!date) return;
    const desc = col.description !== undefined ? r[col.description] : head.map((h, j) => (j === col.date || j === col.amount || j === col.debit || j === col.credit || j === col.balance ? '' : r[j])).filter(Boolean).join(' ');
    const row = { date, description: (desc || '').trim(), debit: null, credit: null, balance: null };
    if (col.debit !== undefined || col.credit !== undefined) {
      const d = parseAmount(r[col.debit] || ''), c = parseAmount(r[col.credit] || '');
      if (d && d.cents) row.debit = d.cents;
      if (c && c.cents) row.credit = c.cents;
    }
    if (row.debit === null && row.credit === null && col.amount !== undefined) {
      const a = parseAmount(r[col.amount] || '');
      if (a) { if (a.sign === -1 || a.marker === 'DR') row.debit = a.cents; else row.credit = a.cents; }
    }
    if (col.balance !== undefined) { const b = parseAmount(r[col.balance] || ''); if (b) row.balance = b.sign === -1 || b.marker === 'DR' ? -b.cents : b.cents; }
    if (row.debit !== null || row.credit !== null) rows.push(row);
  });
  return { rows, opening: null, closing: null, dateOrder: order, warnings: [] };
}

// ---------- OFX / QFX ----------

/** Read an OFX or QFX file (both the older SGML kind and the XML kind). */
export function rowsFromOfx(text) {
  const rows = [];
  const tag = (block, name) => { const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i')); return m ? m[1].trim() : ''; };
  for (const m of String(text).matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const b = m[1];
    const d = tag(b, 'DTPOSTED');
    if (!/^\d{8}/.test(d)) continue;
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const amt = parseAmount(tag(b, 'TRNAMT'), { decimal: '.' });
    if (!amt) continue;
    const name = decodeEntities(tag(b, 'NAME')), memo = decodeEntities(tag(b, 'MEMO'));
    rows.push({ date, description: [name, memo && memo !== name ? memo : ''].filter(Boolean).join(' · '), debit: amt.sign === -1 ? amt.cents : null, credit: amt.sign === -1 ? null : amt.cents, balance: null });
  }
  const bal = String(text).match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)/i);
  let closing = null;
  if (bal) { const a = parseAmount(bal[1], { decimal: '.' }); if (a) closing = a.sign === -1 ? -a.cents : a.cents; }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return { rows, opening: null, closing, dateOrder: 'ymd', warnings: [] };
}
function decodeEntities(s) { return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"); }

// ---------- QIF ----------

/** Read a QIF file. */
export function rowsFromQif(text, opts = {}) {
  const recs = [];
  let cur = {};
  for (const line of String(text).split(/\r?\n/)) {
    if (!line) continue;
    const k = line[0], v = line.slice(1).trim();
    if (k === '^') { if (cur.D) recs.push(cur); cur = {}; }
    else if (k === 'D') cur.D = v.replace(/'/g, '/');
    else if (k === 'T' || k === 'U') cur.T = cur.T || v;
    else if (k === 'P') cur.P = v;
    else if (k === 'M') cur.M = v;
  }
  if (cur.D) recs.push(cur);
  const raws = recs.map((r) => readDate(r.D));
  const order = opts.dateOrder && opts.dateOrder !== 'auto' ? opts.dateOrder : guessOrder(raws, opts.hint || 'mdy');
  const rows = [];
  recs.forEach((r, i) => {
    const date = resolveDate(raws[i], order, new Date().getFullYear());
    const a = parseAmount(r.T || '');
    if (!date || !a) return;
    rows.push({ date, description: [r.P, r.M].filter(Boolean).join(' · '), debit: a.sign === -1 ? a.cents : null, credit: a.sign === -1 ? null : a.cents, balance: null });
  });
  return { rows, opening: null, closing: null, dateOrder: order, warnings: [] };
}

// ---------- Writing ----------

const COLS = ['Date', 'Description', 'Money out', 'Money in', 'Balance'];

/** CSV with one row per transaction. `statement` is included as a first column when several statements are combined. */
export function toCsv(rows, { withStatement = false } = {}) {
  const q = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // Guard against spreadsheet formulas sneaking in through descriptions.
  const safe = (v) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const head = (withStatement ? ['Statement'] : []).concat(COLS);
  const lines = [head.join(',')];
  for (const r of rows) {
    const cells = [r.date, safe(r.description), money(r.debit), money(r.credit), money(r.balance)];
    if (withStatement) cells.unshift(safe(r.statement || ''));
    lines.push(cells.map((c) => q(String(c))).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
const money = (c) => (c === null || c === undefined ? '' : centsToString(c));

/** Excel workbook: one sheet per statement, or a single combined sheet. */
export function toXlsx(statements, { combine = false } = {}) {
  const mk = (rows, withStatement) => [
    (withStatement ? ['Statement'] : []).concat(COLS),
    ...rows.map((r) => (withStatement ? [r.statement || ''] : []).concat([{ date: r.date }, r.description, { money: m(r.debit) }, { money: m(r.credit) }, { money: m(r.balance) }])),
  ];
  const m = (c) => (c === null || c === undefined ? null : c / 100);
  const widths = [12, 48, 14, 14, 14];
  if (combine) return writeXlsx([{ name: 'Transactions', rows: mk(statements.flatMap((s) => s.rows.map((r) => ({ ...r, statement: s.name }))), true), widths: [28, ...widths] }]);
  return writeXlsx(statements.map((s) => ({ name: s.name.replace(/\.[a-z0-9]+$/i, ''), rows: mk(s.rows, false), widths })));
}

/** OFX 1.02 bank statement, which most accounting apps can import. */
export function toOfx(rows, { currency = 'USD', closing = null } = {}) {
  const d = (iso) => iso.replace(/-/g, '');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const start = rows.length ? d(rows[0].date) : '';
  const end = rows.length ? d(rows[rows.length - 1].date) : '';
  const seen = new Map();
  const tx = rows.map((r) => {
    const amt = (r.credit || 0) - (r.debit || 0);
    let id = `${d(r.date)}${String(Math.abs(amt)).padStart(8, '0')}`;
    const k = (seen.get(id) || 0) + 1; seen.set(id, k); id += String(k).padStart(3, '0');
    return `<STMTTRN>\n<TRNTYPE>${amt < 0 ? 'DEBIT' : 'CREDIT'}\n<DTPOSTED>${d(r.date)}\n<TRNAMT>${centsToString(amt)}\n<FITID>${id}\n<NAME>${esc(r.description.slice(0, 32) || 'Transaction')}\n${r.description.length > 32 ? `<MEMO>${esc(r.description.slice(0, 255))}\n` : ''}</STMTTRN>`;
  }).join('\n');
  const last = closing ?? [...rows].reverse().find((r) => r.balance !== null)?.balance ?? null;
  return `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>${end || '19700101'}<LANGUAGE>ENG</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<STMTRS><CURDEF>${currency}<BANKACCTFROM><BANKID>000000000<ACCTID>ROWBOAT<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>${start}<DTEND>${end}
${tx}
</BANKTRANLIST>
${last !== null ? `<LEDGERBAL><BALAMT>${centsToString(last)}<DTASOF>${end}</LEDGERBAL>` : ''}
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`;
}

/** Guess the currency from the statement text, for the OFX file. */
export function guessCurrency(text) {
  const t = String(text);
  const counts = { GBP: (t.match(/£|\bGBP\b/g) || []).length, EUR: (t.match(/€|\bEUR\b/g) || []).length, INR: (t.match(/₹|\bINR\b|\bRs\.?\s/g) || []).length, AUD: (t.match(/\bAUD\b|A\$/g) || []).length, CAD: (t.match(/\bCAD\b|C\$/g) || []).length, USD: (t.match(/\$|\bUSD\b/g) || []).length };
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : 'USD';
}
