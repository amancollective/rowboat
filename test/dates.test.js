import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDate, guessOrder, resolveDate, yearsInText } from '../app/lib/dates.js';

test('reads clear dates', () => {
  assert.deepEqual(readDate('2024-03-05'), { y: 2024, mo: 3, d: 5 });
  assert.equal(resolveDate(readDate('5 Mar 2024'), 'dmy', 2024), '2024-03-05');
  assert.equal(resolveDate(readDate('Mar 5, 2024'), 'dmy', 2024), '2024-03-05');
  assert.equal(resolveDate(readDate('05 Mar'), 'dmy', 2023), '2023-03-05');
});

test('keeps 05/03/2024 ambiguous until the whole statement is seen', () => {
  const r = readDate('05/03/2024');
  assert.equal(r.order, 'ambiguous');
  assert.equal(resolveDate(r, 'dmy', 2024), '2024-03-05');
  assert.equal(resolveDate(r, 'mdy', 2024), '2024-05-03');
});

test('works out day-first or month-first from the other dates', () => {
  const dmy = ['01/03/2024', '15/03/2024', '28/03/2024'].map(readDate);
  const mdy = ['03/01/2024', '03/15/2024', '03/28/2024'].map(readDate);
  assert.equal(guessOrder(dmy, 'mdy'), 'dmy');
  assert.equal(guessOrder(mdy, 'dmy'), 'mdy');
  assert.equal(guessOrder(['01/02/2024'].map(readDate), 'mdy'), 'mdy');
});

test('rejects things that are not dates', () => {
  assert.equal(readDate('Coffee'), null);
  assert.equal(readDate('45/45/2024'), null);
  assert.equal(readDate('1,234.56'), null);
});

test('finds the years a statement mentions', () => {
  assert.deepEqual(yearsInText('Statement 1 December 2023 to 31 January 2024'), [2023, 2024]);
});
