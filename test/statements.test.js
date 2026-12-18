// End to end: made-up statement PDFs go through the same code the app uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pdfjs, { cMapUrl } from './helpers/pdfjs.js';
import { statementPdf, withBalances } from './helpers/statements.js';
import { convert, recheck } from '../app/lib/convert.js';

const run = (bytes, opts = {}) => convert({ name: 'statement.pdf', bytes }, { pdfjs, cMapUrl, ...opts });

test('UK statement with paid out and paid in columns', async () => {
  const rows = withBalances(120000, [
    ['01/03/2024', 'Coffee Corner', -450],
    ['03/03/2024', 'Salary Acme Ltd', 250000],
    ['05/03/2024', ['Card payment', 'Grocer 22 High St'], -3120],
    ['14/03/2024', 'Rent', -95000],
  ]);
  const st = await run(statementPdf({ bank: 'Harbour Bank', opening: 120000, rows, closing: rows.at(-1).balance }));
  assert.equal(st.error, null);
  assert.equal(st.check.status, 'ok');
  assert.equal(st.check.closingOk, true);
  assert.equal(st.rows.length, 4);
  assert.deepEqual(st.rows[2], { date: '2024-03-05', description: 'Card payment Grocer 22 High St', debit: 3120, credit: null, balance: 366430, page: 1 });
  assert.equal(st.rows[1].credit, 250000);
});

test('US statement with month-first dates and one signed amount column', async () => {
  const rows = withBalances(50000, [
    ['03/02/2024', 'Payroll deposit', 180000],
    ['03/14/2024', 'Electric company', -8812],
    ['03/21/2024', 'ATM withdrawal', -4000],
  ]);
  const st = await run(statementPdf({ bank: 'Prairie Credit Union', currency: 'USD $', columns: 'signed', opening: 50000, rows, closing: rows.at(-1).balance }));
  assert.equal(st.check.status, 'ok');
  assert.equal(st.dateOrder, 'mdy');
  assert.deepEqual(st.rows.map((r) => r.date), ['2024-03-02', '2024-03-14', '2024-03-21']);
  assert.equal(st.rows[1].debit, 8812);
});

test('statement that runs over several pages', async () => {
  const list = [];
  for (let d = 1; d <= 28; d++) for (let k = 0; k < 2; k++) list.push([`${String(d).padStart(2, '0')}/02/2024`, `Shop ${d}-${k}`, k ? -(d * 37) : d * 11]);
  const rows = withBalances(100000, list);
  const st = await run(statementPdf({ bank: 'Harbour Bank', perPage: 20, opening: 100000, rows, closing: rows.at(-1).balance }));
  assert.equal(st.rows.length, 56);
  assert.equal(st.check.status, 'ok');
  assert.ok(st.rows.some((r) => r.page === 3));
});

test('newest-first statement is put back in date order', async () => {
  const rows = withBalances(20000, [
    ['02/04/2024', 'Bakery', -650],
    ['09/04/2024', 'Refund Shoe Shop', 4999],
    ['17/04/2024', 'Bus pass', -2400],
  ]).reverse();
  const st = await run(statementPdf({ bank: 'Harbour Bank', rows }));
  assert.equal(st.reversed, true);
  assert.equal(st.check.status, 'ok');
  assert.equal(st.rows[0].description, 'Bakery');
});

test('European amounts with comma decimals', async () => {
  const rows = withBalances(1000000, [['04.03.2024', 'Miete', -85000], ['15.03.2024', 'Gehalt', 312055]]);
  const st = await run(statementPdf({ bank: 'Bank am See', currency: 'EUR', decimal: ',', thousands: '.', opening: 1000000, rows, closing: rows.at(-1).balance }));
  assert.equal(st.check.status, 'ok');
  assert.equal(st.rows[1].credit, 312055);
  assert.equal(st.currency, 'EUR');
});

test('a wrong balance is caught, and fixing the row clears it', async () => {
  const rows = withBalances(10000, [['01/05/2024', 'Lunch', -1200], ['02/05/2024', 'Books', -2500], ['03/05/2024', 'Gift', 5000]]);
  rows[1].balance += 100; // the statement itself (or the reading of it) is off by 1.00
  rows[2].balance += 100;
  const st = await run(statementPdf({ bank: 'Harbour Bank', opening: 10000, rows }));
  assert.equal(st.check.status, 'mismatch');
  assert.equal(st.check.mismatches[0].index, 1);
  st.rows[1].debit = 2400;
  assert.equal(recheck(st).check.status, 'ok');
});

test('a PDF with no text says it looks like a scan', async () => {
  const { PDF } = await import('./helpers/pdf.js');
  const pdf = new PDF(); pdf.addPage(612, 792).rect(50, 50, 100, 100);
  const st = await run(pdf.toBytes());
  assert.equal(st.error, 'scan');
});
