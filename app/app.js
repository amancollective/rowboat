// Rowboat's screen. All the work happens in lib/, which the tests also use.
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { convert, recheck } from './lib/convert.js';
import { toCsv, toXlsx, toOfx } from './lib/formats.js';
import { parseAmount, centsToString, formatCents } from './lib/money.js';
import { readDate, resolveDate } from './lib/dates.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const cMapUrl = new URL('./vendor/pdfjs/cmaps/', import.meta.url).href;

const $ = (s, el = document) => el.querySelector(s);
const statements = []; // { id, file, name, result, el, password }
let nextId = 1;

// ---------- Adding files ----------

const drop = $('#drop'), pick = $('#pick');
$('#choose').addEventListener('click', () => pick.click());
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } });
pick.addEventListener('change', () => { addFiles(pick.files); pick.value = ''; });
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });
// Dropping a file anywhere else shouldn't make the browser open it and lose the work.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { if (!drop.contains(e.target)) { e.preventDefault(); addFiles(e.dataTransfer.files); } });

$('#order').addEventListener('change', () => statements.forEach(run));

async function addFiles(list) {
  for (const file of list) {
    const st = { id: nextId++, file, name: file.name, result: null, password: undefined };
    st.el = makeCard(st);
    $('#list').append(st.el);
    statements.push(st);
    await run(st);
  }
}

async function run(st) {
  setStatus(st, 'busy', 'Reading…');
  try {
    const bytes = new Uint8Array(await st.file.arrayBuffer());
    st.result = await convert({ name: st.name, bytes }, { pdfjs, cMapUrl, password: st.password, dateOrder: $('#order').value });
    $('.unlock', st.el).hidden = true;
  } catch (err) {
    if (err && err.name === 'PasswordException') {
      const unlock = $('.unlock', st.el);
      unlock.hidden = false;
      $('.pw-error', st.el).textContent = st.password ? 'That password didn\'t open it. Try again.' : '';
      setStatus(st, 'warn', 'Needs its password');
      $('.pw', st.el).focus();
      return;
    }
    console.error(err);
    st.result = null;
    setStatus(st, 'bad', 'Couldn\'t read this file');
    $('.meta', st.el).textContent = 'It may be damaged, or not a bank statement. Try downloading it from your bank again.';
    refreshExport();
    return;
  }
  render(st);
}

// ---------- One statement card ----------

function makeCard(st) {
  const el = $('#card').content.firstElementChild.cloneNode(true);
  $('.name', el).textContent = st.name;
  $('.remove', el).addEventListener('click', () => {
    statements.splice(statements.indexOf(st), 1);
    el.remove();
    refreshExport();
  });
  const open = () => { st.password = $('.pw', el).value; run(st); };
  $('.open', el).addEventListener('click', open);
  $('.pw', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  return el;
}

function setStatus(st, kind, text) {
  const s = $('.status', st.el);
  s.className = `status ${kind}`;
  s.textContent = text;
}

function render(st) {
  const r = st.result;
  const meta = $('.meta', st.el);
  if (r.error === 'scan') {
    setStatus(st, 'bad', 'Looks like a scan');
    meta.textContent = 'This PDF is a picture of a statement, with no text to read. Download the statement from your bank\'s website instead of scanning a paper copy.';
  } else if (r.error) {
    setStatus(st, 'bad', 'No transactions found');
    meta.textContent = r.kind === 'unknown' ? 'Rowboat reads PDF, CSV, OFX and QIF files.' : 'Rowboat couldn\'t find a table of transactions in this file.';
  } else {
    summarise(st);
  }
  fillTable(st);
  refreshExport();
}

function summarise(st) {
  const r = st.result, c = r.check;
  const n = r.rows.length;
  const parts = [`${n} ${n === 1 ? 'row' : 'rows'}`, `${formatCents(c.moneyIn)} in`, `${formatCents(c.moneyOut)} out`];
  if (r.rows.length) parts.push(`${r.rows[0].date} to ${r.rows[n - 1].date}`);
  if (r.reversed) parts.push('put in date order');
  $('.meta', st.el).textContent = parts.join(' · ');
  if (c.status === 'ok') setStatus(st, 'ok', `All ${n} rows add up`);
  else if (c.status === 'no-balances') setStatus(st, 'warn', 'No balances to check against');
  else {
    const m = c.mismatches[0];
    const off = formatCents(Math.abs(m.found - m.expected));
    setStatus(st, 'bad', m.closing ? `Closing balance is off by ${off}` : `Row ${m.index + 1} is off by ${off}`);
  }
  const bad = new Set(c.mismatches.map((m) => m.index));
  st.el.querySelectorAll('tbody tr').forEach((tr, i) => tr.classList.toggle('off', bad.has(i)));
}

function fillTable(st) {
  const body = $('tbody', st.el);
  body.textContent = '';
  const rows = st.result?.rows || [];
  rows.forEach((row, i) => body.append(rowEl(st, row, i)));
  $('.rows', st.el).hidden = !rows.length;
  if (st.result && !st.result.error) summarise(st);
}

function rowEl(st, row, i) {
  const tr = document.createElement('tr');
  const field = (cls, value, onChange, label) => {
    const td = document.createElement('td');
    td.className = cls;
    const input = document.createElement('input');
    input.className = 'cell';
    input.value = value;
    input.setAttribute('aria-label', `${label}, row ${i + 1}`);
    input.addEventListener('change', () => { onChange(input.value.trim(), input); recheck(st.result); summarise(st); });
    td.append(input);
    return td;
  };
  const money = (key, label) => field('num' + (key === 'balance' ? ' bal' : ''), row[key] == null ? '' : centsToString(row[key]), (v, input) => {
    if (!v) { row[key] = null; return; }
    const a = parseAmount(v);
    if (a) row[key] = key === 'balance' && (a.sign < 0 || a.marker === 'DR') ? -a.cents : a.cents;
    input.value = row[key] == null ? '' : centsToString(row[key]);
  }, label);
  tr.append(
    field('date', row.date, (v, input) => {
      const d = resolveDate(readDate(v), st.result.dateOrder || 'dmy', Number(row.date.slice(0, 4)));
      if (d) row.date = d;
      input.value = row.date;
    }, 'Date'),
    field('desc', row.description, (v) => { row.description = v; }, 'Description'),
    money('debit', 'Money out'), money('credit', 'Money in'), money('balance', 'Balance'),
  );
  const td = document.createElement('td');
  const del = document.createElement('button');
  del.type = 'button'; del.className = 'link del'; del.textContent = 'Delete';
  del.setAttribute('aria-label', `Delete row ${i + 1}`);
  del.addEventListener('click', () => { st.result.rows.splice(i, 1); recheck(st.result); fillTable(st); refreshExport(); });
  td.append(del);
  tr.append(td);
  return tr;
}

// ---------- Downloads ----------

const ready = () => statements.filter((s) => s.result && !s.result.error);

function refreshExport() {
  $('#export').hidden = !ready().length;
}

function save(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const base = (name) => name.replace(/\.[a-z0-9]+$/i, '');
const outName = (ext) => (ready().length === 1 ? base(ready()[0].name) : 'statements') + ext;

$('#dl-xlsx').addEventListener('click', () => {
  const list = ready().map((s) => ({ name: s.name, rows: s.result.rows }));
  save(outName('.xlsx'), toXlsx(list, { combine: $('#combine').checked }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
$('#dl-csv').addEventListener('click', () => {
  const list = ready();
  const rows = list.flatMap((s) => s.result.rows.map((r) => ({ ...r, statement: s.name })));
  save(outName('.csv'), toCsv(rows, { withStatement: list.length > 1 }), 'text/csv');
});
$('#dl-ofx').addEventListener('click', () => {
  // OFX holds one account statement per file, so each statement gets its own file.
  for (const s of ready()) save(base(s.name) + '.ofx', toOfx(s.result.rows, { currency: s.result.currency, closing: s.result.closing }), 'application/x-ofx');
});
$('#clear').addEventListener('click', () => {
  statements.length = 0;
  $('#list').textContent = '';
  refreshExport();
});
