import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, looksLikeAmount, centsToString, formatCents } from '../app/lib/money.js';

test('reads everyday amounts', () => {
  assert.equal(parseAmount('1,234.56').cents, 123456);
  assert.equal(parseAmount('£45.00').cents, 4500);
  assert.equal(parseAmount('12').cents, 1200);
  assert.equal(parseAmount('0.5').cents, 50);
});

test('reads negative amounts in each style', () => {
  assert.deepEqual([parseAmount('(45.00)').cents, parseAmount('(45.00)').sign], [4500, -1]);
  assert.equal(parseAmount('-12.30').sign, -1);
  assert.equal(parseAmount('12.30-').sign, -1);
  assert.equal(parseAmount('12.30').sign, 0);
});

test('reads CR and DR markers', () => {
  assert.equal(parseAmount('45.00 CR').marker, 'CR');
  assert.equal(parseAmount('45.00Dr').marker, 'DR');
  assert.equal(parseAmount('45.00 CR').cents, 4500);
});

test('reads comma decimals and Indian grouping', () => {
  assert.equal(parseAmount('1.234,56').cents, 123456);
  assert.equal(parseAmount('12,50').cents, 1250);
  assert.equal(parseAmount('₹ 2,50,000.00').cents, 25000000);
});

test('ignores text that is not an amount', () => {
  assert.equal(parseAmount('Coffee'), null);
  assert.equal(parseAmount(''), null);
  assert.equal(looksLikeAmount('Ref 2024'), false);
  assert.equal(looksLikeAmount('1,200.00'), true);
});

test('writes cents back out', () => {
  assert.equal(centsToString(123456), '1234.56');
  assert.equal(centsToString(-5), '-0.05');
  assert.equal(formatCents(123456), '1,234.56');
});
