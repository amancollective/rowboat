// One statement file in, checked rows out. Shared by the app and the tests.

import { readPdf } from './pdftext.js';
import { parseStatement } from './parse.js';
import { checkBalances, fixOrder } from './check.js';
import { rowsFromCsv, rowsFromOfx, rowsFromQif, guessCurrency } from './formats.js';

const dec = new TextDecoder();

/** What kind of file this is, from its name and first bytes. */
export function fileKind(name, bytes) {
  const head = dec.decode(bytes.slice(0, 400));
  if (head.startsWith('%PDF')) return 'pdf';
  if (/OFXHEADER|<OFX>/i.test(head)) return 'ofx';
  if (/^!Type:/im.test(head) || /\.qif$/i.test(name)) return 'qif';
  if (/\.(csv|txt|tsv)$/i.test(name) || /[,;\t]/.test(head)) return 'csv';
  return 'unknown';
}

/**
 * @param {{name:string, bytes:Uint8Array}} file
 * @param {{pdfjs?:object, cMapUrl?:string, password?:string, dateOrder?:'auto'|'dmy'|'mdy'}} opts
 */
export async function convert(file, opts = {}) {
  const kind = fileKind(file.name, file.bytes);
  let parsed, text = '';
  if (kind === 'pdf') {
    const pdf = await readPdf(opts.pdfjs, file.bytes, { password: opts.password, cMapUrl: opts.cMapUrl });
    text = pdf.text;
    if (!text.replace(/\s/g, '').length) {
      return { name: file.name, kind, rows: [], error: 'scan', currency: 'USD', check: checkBalances([]) };
    }
    const hint = guessCurrency(text) === 'USD' ? 'mdy' : 'dmy';
    parsed = parseStatement(pdf.pages.flatMap((p) => p.lines), { dateOrder: opts.dateOrder, text, hint });
  } else {
    text = dec.decode(file.bytes);
    const hint = guessCurrency(text) === 'USD' ? 'mdy' : 'dmy';
    if (kind === 'ofx') parsed = rowsFromOfx(text);
    else if (kind === 'qif') parsed = rowsFromQif(text, { dateOrder: opts.dateOrder, hint });
    else if (kind === 'csv') parsed = rowsFromCsv(text, { dateOrder: opts.dateOrder, hint });
    else return { name: file.name, kind, rows: [], error: 'unknown', currency: 'USD', check: checkBalances([]) };
  }
  const { rows, reversed } = fixOrder(parsed.rows, parsed.opening, parsed.closing);
  const check = checkBalances(rows, parsed.opening, parsed.closing);
  return {
    name: file.name, kind, rows, reversed, check,
    opening: parsed.opening, closing: parsed.closing, dateOrder: parsed.dateOrder,
    currency: guessCurrency(text), error: rows.length ? null : 'no-rows',
  };
}

/** Re-run the check after someone edits a row. */
export function recheck(statement) {
  statement.check = checkBalances(statement.rows, statement.opening, statement.closing);
  return statement;
}
