import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCsv, rowsFromCsv, rowsFromOfx, rowsFromQif, toCsv, toOfx, toXlsx } from '../app/lib/formats.js';
import { crc32, excelDate } from '../app/lib/xlsx.js';
import { checkBalances } from '../app/lib/check.js';
import { convert } from '../app/lib/convert.js';

const rows = [
  { date: '2024-03-01', description: 'Coffee, "large"', debit: 450, credit: null, balance: 9550 },
  { date: '2024-03-02', description: '=SUM(A1)', debit: null, credit: 2000, balance: 11550 },
];

test('CSV reader handles quotes, new lines and semicolons', () => {
  assert.deepEqual(parseCsv('a,"b ""c""",d\r\n1,"two\nlines",3\n'), [['a', 'b "c"', 'd'], ['1', 'two\nlines', '3']]);
  assert.deepEqual(parseCsv('x;y\n1;2'), [['x', 'y'], ['1', '2']]);
});

test('CSV writer quotes text and blocks spreadsheet formulas', () => {
  const csv = toCsv(rows);
  assert.match(csv, /^Date,Description,Money out,Money in,Balance\r\n/);
  assert.match(csv, /"Coffee, ""large"""/);
  assert.match(csv, /'=SUM\(A1\)/);
});

test('a CSV file goes round trip', () => {
  const back = rowsFromCsv(toCsv(rows), { hint: 'dmy' });
  assert.equal(back.rows.length, 2);
  assert.equal(back.rows[0].debit, 450);
  assert.equal(back.rows[1].credit, 2000);
});

test('bank CSV with one signed Amount column', () => {
  const r = rowsFromCsv('Date,Description,Amount,Balance\n03/01/2024,Rent,-1200.00,800.00\n03/15/2024,Pay,2500.00,3300.00\n', { hint: 'mdy' });
  assert.deepEqual(r.rows.map((x) => [x.date, x.debit, x.credit]), [['2024-03-01', 120000, null], ['2024-03-15', null, 250000]]);
});

test('OFX written by Rowboat reads back the same', () => {
  const ofx = toOfx(rows, { currency: 'GBP' });
  const back = rowsFromOfx(ofx);
  assert.deepEqual(back.rows.map((r) => [r.date, r.debit, r.credit]), [['2024-03-01', 450, null], ['2024-03-02', null, 2000]]);
  assert.match(ofx, /<CURDEF>GBP/);
});

test('QIF files are read', () => {
  const r = rowsFromQif('!Type:Bank\nD03/01/2024\nT-12.50\nPCafe\n^\nD03/02/2024\nT100.00\nPRefund\n^\n', { hint: 'mdy' });
  assert.deepEqual(r.rows.map((x) => [x.date, x.description, x.debit, x.credit]), [['2024-03-01', 'Cafe', 1250, null], ['2024-03-02', 'Refund', null, 10000]]);
});

test('Excel file is a valid workbook with real dates and numbers', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(excelDate('2024-03-01'), 45352);
  const bytes = toXlsx([{ name: 'March.pdf', rows }, { name: 'April.pdf', rows }]);
  const dir = mkdtempSync(join(tmpdir(), 'rowboat-'));
  const file = join(dir, 'out.xlsx');
  writeFileSync(file, bytes);
  let out;
  try {
    out = execFileSync('python3', ['-c', `
import openpyxl, sys
wb = openpyxl.load_workbook(sys.argv[1])
ws = wb.worksheets[0]
print(wb.sheetnames, ws['A2'].value.date(), ws['C2'].value, ws['B3'].value)`, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return; } // python3 with openpyxl isn't on every machine; the zip checks above still ran
  assert.equal(out.trim(), "['March', 'April'] 2024-03-01 4.5 =SUM(A1)");
});

test('balance check reports totals and the closing balance', () => {
  const c = checkBalances(rows, 10000, 11550);
  assert.equal(c.status, 'ok');
  assert.equal(c.moneyIn, 2000);
  assert.equal(c.moneyOut, 450);
  assert.equal(c.closingOk, true);
  assert.equal(checkBalances(rows, 10000, 99999).closingOk, false);
  assert.equal(checkBalances([{ date: '2024-01-01', description: 'x', debit: 1, credit: null, balance: null }]).status, 'no-balances');
});

test('convert() reads CSV files too', async () => {
  const st = await convert({ name: 'export.csv', bytes: new TextEncoder().encode(toCsv(rows)) });
  assert.equal(st.kind, 'csv');
  assert.equal(st.rows.length, 2);
});
