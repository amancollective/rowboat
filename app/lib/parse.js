// Finds the transactions in the lines of a statement.
// Input: lines from pdftext.js. Output: rows of { date, description, debit, credit, balance } (amounts in cents).

import { parseAmount, looksLikeAmount } from './money.js';
import { readDate, guessOrder, resolveDate, yearsInText } from './dates.js';

const COLS = {
  date: /^(date|txn date|trans(action)? date|posting date|post date|value date|booking date|transaction date)$/i,
  description: /^(description|details|transaction details|particulars|narration|transaction|payee|memo|reference|transaction description)$/i,
  debit: /^(debits?|withdrawals?|withdrawal amount|paid out|money out|payments?|debit amount|out|charges?|withdrawals? \(.+\)|debits? \(.+\)|amount debited|dr)$/i,
  credit: /^(credits?|deposits?|deposit amount|paid in|money in|credit amount|in|receipts?|deposits? \(.+\)|credits? \(.+\)|amount credited|cr)$/i,
  amount: /^(amount|transaction amount|amount \(.+\)|value)$/i,
  balance: /^(balance|running balance|balance \(.+\)|closing balance|available balance|ledger balance)$/i,
};
const OPENING = /\b(opening|previous|starting|beginning|start|last statement)\s+balance\b|\bbalance\s+(brought|b\/f|bf)\b|\bbrought\s+forward\b|\bb\/f\b/i;
const CLOSING = /\b(closing|ending|new|end|final)\s+balance\b|\bbalance\s+(carried|c\/f|cf)\b|\bcarried\s+forward\b|\bc\/f\b/i;
const SKIP = /^(total|totals|sub-?total|page \d|continued|balance summary|account summary|\*+)/i;
const CREDIT_WORDS = /\b(deposit|salary|payroll|refund|interest (paid|earned|credit)|transfer from|payment received|credit|reversal|cashback|dividend|incoming|received)\b/i;

/**
 * @param {Array<{page:number,y:number,tokens:Array<{str:string,x0:number,x1:number}>}>} lines
 * @param {object} [opts] { dateOrder: 'auto'|'dmy'|'mdy', text: whole statement text (for the year) }
 */
export function parseStatement(lines, opts = {}) {
  const warnings = [];
  const years = yearsInText(opts.text || lines.map((l) => l.tokens.map((t) => t.str).join(' ')).join('\n'));
  const baseYear = years.length ? Math.min(...years.filter((y) => y >= Math.max(...years) - 1)) : new Date().getFullYear();

  // 1. Read every line into a candidate.
  let header = null;
  const cands = [];
  for (const line of lines) {
    const h = readHeader(line);
    if (h) { header = h; continue; }
    const joined = line.tokens.map((t) => t.str).join(' ');
    if (OPENING.test(joined) || CLOSING.test(joined)) {
      const amts = trailingAmounts(line.tokens);
      if (amts.length) cands.push({ kind: OPENING.test(joined) ? 'opening' : 'closing', amount: amts[amts.length - 1], line });
      continue;
    }
    if (SKIP.test(joined.trim())) { cands.push({ kind: 'break', line }); continue; }
    const { raw, rest } = leadingDate(line.tokens);
    const amts = trailingAmounts(rest);
    const textTokens = rest.slice(0, rest.length - amts.length);
    const text = textTokens.map((t) => t.str).join(' ').trim();
    cands.push({ kind: 'line', raw, amts, text, textX: textTokens[0]?.x0, line, header });
  }

  // 2. Decide day-first or month-first.
  const raws = cands.filter((c) => c.raw).map((c) => c.raw);
  const hint = opts.dateOrder && opts.dateOrder !== 'auto' ? opts.dateOrder : (opts.hint || 'dmy');
  const order = opts.dateOrder && opts.dateOrder !== 'auto' ? opts.dateOrder : guessOrder(raws, hint);

  // 3. Build rows.
  const rows = [];
  let opening = null, closing = null, pending = null, last = null, year = baseYear, lastMonth = null;
  const dateOf = (raw) => {
    if (!raw.y) {
      const mo = raw.order === 'ambiguous' ? (order === 'mdy' ? raw.a : raw.b) : raw.mo;
      if (lastMonth && mo < lastMonth && lastMonth - mo > 6) year++;
      lastMonth = mo;
      return resolveDate(raw, order, year);
    }
    return resolveDate(raw, order, raw.y);
  };
  const finish = (row) => { if (row && (row.debit !== null || row.credit !== null || row.amount !== null)) rows.push(row); };

  for (const c of cands) {
    if (c.kind === 'opening') { if (opening === null && !rows.length) opening = signed(c.amount); continue; }
    if (c.kind === 'closing') { closing = signed(c.amount); continue; }
    if (c.kind === 'break') { finish(pending); pending = null; last = null; continue; }
    const { raw, amts, text } = c;
    if (raw) {
      finish(pending); pending = null;
      const date = dateOf(raw);
      if (!date) continue;
      const row = newRow(date, text, c.line.page);
      if (amts.length) { assign(row, amts, c.header); rows.push(row); last = row; }
      else { pending = row; last = null; }
      continue;
    }
    if (pending) {
      if (text) pending.description = join(pending.description, text);
      if (amts.length) { assign(pending, amts, c.header); rows.push(pending); last = pending; pending = null; }
      continue;
    }
    if (!last) continue;
    if (amts.length && text) {
      // Same day as the row above: some banks print the date once per day.
      const row = newRow(last.date, text, c.line.page);
      assign(row, amts, c.header); rows.push(row); last = row;
    } else if (!amts.length && text && sameBlock(last, c)) {
      if ((last._extra = (last._extra || 0) + 1) <= 3) last.description = join(last.description, text);
    }
  }
  finish(pending);

  // 4. Settle which way single-column amounts go.
  resolveDirections(rows, opening);
  for (const r of rows) { delete r._extra; delete r._y; }
  if (!rows.length) warnings.push('no-rows');
  return { rows, opening, closing, dateOrder: order, warnings };
}

function newRow(date, description, page) {
  return { date, description: description || '', debit: null, credit: null, amount: null, balance: null, page };
}
const join = (a, b) => (a ? a + ' ' : '') + b;
const signed = (a) => (a.sign === -1 || a.marker === 'DR' ? -a.cents : a.cents);
function sameBlock(last, c) { return c.line.page === last.page; }

// Header lines name the columns. Returns column positions, or null if this isn't a header.
function readHeader(line) {
  const found = {};
  for (const t of line.tokens) {
    const label = t.str.trim().replace(/[:.]$/, '');
    for (const [k, re] of Object.entries(COLS)) if (re.test(label) && !found[k]) { found[k] = t; break; }
  }
  const amountCols = ['debit', 'credit', 'amount', 'balance'].filter((k) => found[k]);
  if (!found.date && !found.description) return null;
  if (amountCols.length < 1 || Object.keys(found).length < 3) return null;
  return Object.fromEntries(Object.entries(found).map(([k, t]) => [k, { x0: t.x0, x1: t.x1, mid: (t.x0 + t.x1) / 2 }]));
}

// The date at the start of a line, which may share a token with the description.
function leadingDate(tokens) {
  if (!tokens.length) return { raw: null, rest: tokens };
  const first = tokens[0];
  const words = first.str.split(/\s+/);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const raw = readDate(words.slice(0, n).join(' '));
    if (raw) {
      const restWords = words.slice(n);
      let rest = tokens.slice(1);
      if (restWords.length) {
        const share = (first.x1 - first.x0) * (restWords.join(' ').length / first.str.length);
        rest = [{ str: restWords.join(' '), x0: first.x1 - share, x1: first.x1 }, ...rest];
      }
      // A second date column (posting date) right after the first: skip it.
      if (rest.length && readDate(rest[0].str.split(/\s+/).slice(0, 3).join(' ')) && rest[0].str.split(/\s+/).length <= 3) {
        const again = leadingDate(rest);
        if (again.raw) rest = again.rest;
      }
      return { raw, rest };
    }
  }
  // "05" "Mar" as separate tokens
  if (tokens.length > 1) {
    const raw = readDate(tokens[0].str + ' ' + tokens[1].str);
    if (raw && tokens[1].x0 - tokens[0].x1 < 12) return { raw, rest: tokens.slice(2) };
  }
  return { raw: null, rest: tokens };
}

// Amount tokens at the end of the line, left to right.
function trailingAmounts(tokens) {
  const out = [];
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    const parts = t.str.split(/\s+(?=[-(]?[$£€₹]?\d)/);
    // A token may hold "12.00 1,234.56" if the columns were close together.
    if (parts.length > 1 && parts.every((p) => looksLikeAmount(p))) {
      const w = (t.x1 - t.x0) / t.str.length;
      let x = t.x0;
      const split = parts.map((p) => { const tok = { str: p, x0: x, x1: x + p.length * w }; x += (p.length + 1) * w; return tok; });
      out.unshift(...split.map((s) => ({ ...parseAmount(s.str), x0: s.x0, x1: s.x1 })));
      continue;
    }
    if (!looksLikeAmount(t.str)) break;
    out.unshift({ ...parseAmount(t.str), x0: t.x0, x1: t.x1 });
  }
  return out;
}

// Put each amount in its column: by the header if there is one, otherwise by position.
function assign(row, amts, header) {
  if (header && (header.debit || header.credit || header.amount || header.balance)) {
    const cols = ['debit', 'credit', 'amount', 'balance'].filter((k) => header[k]);
    const used = new Set();
    for (const a of amts) {
      let best = null, bestD = Infinity;
      for (const k of cols) {
        if (used.has(k)) continue;
        const col = header[k];
        const d = Math.min(Math.abs(a.x1 - col.x1), Math.abs((a.x0 + a.x1) / 2 - col.mid));
        if (d < bestD) { bestD = d; best = k; }
      }
      if (!best) continue;
      used.add(best);
      put(row, best, a);
    }
    if (row.debit === null && row.credit === null && row.amount === null && row.balance !== null && amts.length > 1) {
      // Header didn't help: fall back to position.
      row.balance = null; byPosition(row, amts);
    }
    return;
  }
  byPosition(row, amts);
}

function byPosition(row, amts) {
  if (amts.length === 1) put(row, 'amount', amts[0]);
  else if (amts.length === 2) { put(row, 'amount', amts[0]); put(row, 'balance', amts[1]); }
  else { put(row, 'debit', amts[amts.length - 3]); put(row, 'credit', amts[amts.length - 2]); put(row, 'balance', amts[amts.length - 1]); fixDebitCredit(row); }
}

function fixDebitCredit(row) {
  // With three numbers and both debit and credit filled, one is usually a zero placeholder.
  if (row.debit === 0) row.debit = null;
  if (row.credit === 0) row.credit = null;
}

function put(row, col, a) {
  if (col === 'balance') { row.balance = signed(a); return; }
  if (col === 'debit') { row.debit = a.cents; return; }
  if (col === 'credit') { row.credit = a.cents; return; }
  // single amount column
  if (a.marker === 'CR') row.credit = a.cents;
  else if (a.marker === 'DR') row.debit = a.cents;
  else if (a.sign === -1) row.debit = a.cents;
  else row.amount = { cents: a.cents, sign: a.sign };
}

// Rows with an unsigned single amount: use the running balance to tell in from out,
// then wording, then call it money out (and say it was a guess).
function resolveDirections(rows, opening) {
  let prev = opening;
  for (const r of rows) {
    if (r.amount) {
      const { cents, sign } = r.amount;
      if (prev !== null && r.balance !== null && r.balance - prev === cents) r.credit = cents;
      else if (prev !== null && r.balance !== null && prev - r.balance === cents) r.debit = cents;
      else if (sign === 1 || CREDIT_WORDS.test(r.description)) { r.credit = cents; r.guessed = true; }
      else { r.debit = cents; r.guessed = true; }
      r.amount = null;
    }
    if (r.balance !== null) prev = r.balance;
  }
  for (const r of rows) delete r.amount;
}
