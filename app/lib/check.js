// The balance check: does every row add up?

/**
 * Walk the rows and check each running balance against the one before it.
 * @returns {{ status: 'ok'|'mismatch'|'no-balances', checked: number, mismatches: Array<{index:number, expected:number, found:number}>,
 *   moneyIn: number, moneyOut: number, opening: number|null, closing: number|null, closingOk: boolean|null }}
 */
export function checkBalances(rows, opening = null, closing = null) {
  let prev = opening;
  let checked = 0;
  const mismatches = [];
  let moneyIn = 0, moneyOut = 0;
  rows.forEach((r, i) => {
    moneyIn += r.credit || 0;
    moneyOut += r.debit || 0;
    if (r.balance === null || r.balance === undefined) {
      if (prev !== null) prev = prev + (r.credit || 0) - (r.debit || 0);
      return;
    }
    if (prev !== null) {
      const expected = prev + (r.credit || 0) - (r.debit || 0);
      checked++;
      if (expected !== r.balance) mismatches.push({ index: i, expected, found: r.balance });
    }
    prev = r.balance;
  });
  const hasBalances = rows.some((r) => r.balance !== null && r.balance !== undefined) || opening !== null;
  let closingOk = null;
  if (closing !== null && prev !== null) closingOk = prev === closing;
  else if (closing !== null && opening !== null) closingOk = opening + moneyIn - moneyOut === closing;
  if (closingOk === false && !mismatches.length) mismatches.push({ index: rows.length, expected: prev ?? opening + moneyIn - moneyOut, found: closing, closing: true });
  const status = !hasBalances && closing === null ? 'no-balances' : mismatches.length ? 'mismatch' : 'ok';
  return { status, checked, mismatches, moneyIn, moneyOut, opening, closing, closingOk };
}

/**
 * Some banks list the newest transaction first. If the balances only add up when the rows are
 * reversed, reverse them. Returns { rows, reversed }.
 */
export function fixOrder(rows, opening = null, closing = null) {
  if (rows.length < 2) return { rows, reversed: false };
  const fwd = checkBalances(rows, opening, closing);
  if (fwd.status !== 'mismatch') return { rows, reversed: false };
  const rev = [...rows].reverse();
  const back = checkBalances(rev, opening, closing);
  if (back.mismatches.length < fwd.mismatches.length && back.checked >= fwd.checked) return { rows: rev, reversed: true };
  // Newest-first statements often have no opening line we can use, so try without it.
  const bare = checkBalances(rev, null, null);
  const fwdBare = checkBalances(rows, null, null);
  if (bare.status === 'ok' && fwdBare.status === 'mismatch') return { rows: rev, reversed: true };
  return { rows, reversed: false };
}
