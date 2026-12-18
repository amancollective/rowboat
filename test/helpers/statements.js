// Builds small, made-up bank statement PDFs for the tests. Every name and number is invented.
import { PDF, textWidth } from './pdf.js';
const right = (str, edge) => edge - textWidth(str, 'helvetica', 9);

/**
 * @param {object} s { bank, currency, columns: 'split'|'signed', dates: (row)=>string, opening, rows:[{date, desc, debit, credit, balance}], closing, extra:[] }
 */
export function statementPdf(s) {
  const pdf = new PDF({ title: `${s.bank} statement` });
  const perPage = s.perPage || 30;
  const pages = [];
  for (let i = 0; i < s.rows.length; i += perPage) pages.push(s.rows.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  pages.forEach((rows, pi) => {
    const p = pdf.addPage(612, 792);
    let y = 740;
    p.text(s.bank, 50, y, { font: 'helvetica-bold', size: 16 }); y -= 20;
    p.text(`Statement period ${s.period || '1 March 2024 to 31 March 2024'}`, 50, y, { size: 9 }); y -= 14;
    p.text(`Account number ****1234   Currency ${s.currency || 'GBP'}`, 50, y, { size: 9 }); y -= 26;
    const x = { date: 50, desc: 120, debit: 360, credit: 430, balance: 510 };
    const head = s.columns === 'signed'
      ? [['Date', x.date], ['Description', x.desc], ['Amount', x.credit], ['Balance', x.balance]]
      : [['Date', x.date], ['Description', x.desc], ['Paid out', x.debit], ['Paid in', x.credit], ['Balance', x.balance]];
    for (const [t, hx] of head) p.text(t, hx, y, { font: 'helvetica-bold', size: 9 });
    y -= 16;
    if (pi === 0 && s.opening != null) {
      p.text(s.openingLabel || 'Opening balance', x.desc, y, { size: 9 });
      p.text(money(s.opening, s), right(money(s.opening, s), x.balance + 60), y, { size: 9 }); y -= 14;
    }
    for (const r of rows) {
      p.text(r.date, x.date, y, { size: 9 });
      const lines = Array.isArray(r.desc) ? r.desc : [r.desc];
      p.text(lines[0], x.desc, y, { size: 9 });
      if (s.columns === 'signed') {
        const amt = r.credit ? money(r.credit, s) : '-' + money(r.debit, s);
        p.text(amt, x.credit + 60, y, { size: 9, align: 'right' });
      } else {
        if (r.debit) p.text(money(r.debit, s), right(money(r.debit, s), x.debit + 60), y, { size: 9 });
        if (r.credit) p.text(money(r.credit, s), right(money(r.credit, s), x.credit + 60), y, { size: 9 });
      }
      if (r.balance != null) p.text(money(r.balance, s), right(money(r.balance, s), x.balance + 60), y, { size: 9 });
      y -= 12;
      for (const more of lines.slice(1)) { p.text(more, x.desc, y, { size: 9 }); y -= 12; }
      y -= 2;
    }
    if (pi === pages.length - 1 && s.closing != null) {
      y -= 6;
      p.text('Closing balance', x.desc, y, { size: 9 });
      p.text(money(s.closing, s), right(money(s.closing, s), x.balance + 60), y, { size: 9 });
    }
    p.text(`Page ${pi + 1} of ${pages.length}`, 50, 40, { size: 8 });
  });
  return pdf.toBytes();
}

function money(cents, s) {
  const neg = cents < 0; const v = Math.abs(cents);
  const whole = Math.floor(v / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, s.thousands ?? ',');
  return (neg ? '-' : '') + whole + (s.decimal ?? '.') + String(v % 100).padStart(2, '0');
}

/** Build rows with running balances from a list of [date, desc, signedCents]. */
export function withBalances(opening, list) {
  let bal = opening;
  return list.map(([date, desc, amt]) => {
    bal += amt;
    return { date, desc, debit: amt < 0 ? -amt : 0, credit: amt > 0 ? amt : 0, balance: bal };
  });
}
