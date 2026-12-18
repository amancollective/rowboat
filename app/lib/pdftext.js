// Reads the words on each PDF page, with their positions, and groups them into lines.
// Uses Mozilla's pdf.js, which is passed in so the same code runs in the browser and in tests.

/**
 * @param {object} pdfjs the pdf.js module
 * @param {Uint8Array} bytes the PDF file
 * @param {object} [opts] { password, cMapUrl }
 * @returns {Promise<{pages: Array<{width:number, lines: Line[]}>, text: string}>}
 * A Line is { page, y, tokens: [{ str, x0, x1 }] } with tokens left to right.
 */
export async function readPdf(pdfjs, bytes, opts = {}) {
  const task = pdfjs.getDocument({
    data: bytes, password: opts.password, cMapUrl: opts.cMapUrl, cMapPacked: true,
    isEvalSupported: false, verbosity: 0, useSystemFonts: false,
  });
  const doc = await task.promise;
  const pages = [];
  let text = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items
      .filter((it) => typeof it.str === 'string')
      .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8 }));
    const lines = groupLines(items, n);
    pages.push({ width: view.width, lines });
    text += lines.map((l) => l.tokens.map((t) => t.str).join(' ')).join('\n') + '\n';
    page.cleanup();
  }
  await task.destroy();
  return { pages, text };
}

/** Group positioned text items into lines (top to bottom) of tokens (left to right). Exported for tests. */
export function groupLines(items, page = 1) {
  const sorted = items.filter((i) => i.str.trim() || i.str === ' ').sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const tol = Math.max(2, it.h * 0.45);
    let row = rows.find((r) => Math.abs(r.y - it.y) <= tol);
    if (!row) { row = { y: it.y, h: it.h, items: [] }; rows.push(row); }
    row.items.push(it);
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => ({ page, y: r.y, tokens: tokenize(r.items.sort((a, b) => a.x - b.x), r.h) }))
    .filter((l) => l.tokens.length);
}

// Turn the items on one line into tokens. Items close together join into one token;
// runs of two or more spaces inside an item split it (statements often pad columns with spaces).
function tokenize(items, h) {
  const pieces = [];
  for (const it of items) {
    if (!it.str.trim()) { pieces.push({ space: true, x0: it.x, x1: it.x + it.w }); continue; }
    const parts = it.str.split(/(\s{2,})/);
    const perChar = it.str.length ? it.w / it.str.length : 0;
    let offset = 0;
    for (const p of parts) {
      if (p && !/^\s+$/.test(p)) {
        const lead = p.length - p.trimStart().length;
        const x0 = it.x + (offset + lead) * perChar;
        pieces.push({ str: p.trim(), x0, x1: x0 + p.trim().length * perChar });
      } else if (p) {
        pieces.push({ space: true, x0: it.x + offset * perChar, x1: it.x + (offset + p.length) * perChar, wide: true });
      }
      offset += p.length;
    }
  }
  const gapJoin = Math.max(1.5, h * 0.35); // a word space is about a quarter of the font size
  const tokens = [];
  let cur = null;
  for (const p of pieces) {
    if (p.space) { if (cur && (p.wide || p.x1 - p.x0 > h * 0.9)) { tokens.push(cur); cur = null; } continue; }
    if (cur && p.x0 - cur.x1 <= gapJoin) {
      const gap = p.x0 - cur.x1;
      cur.str += (gap > h * 0.12 ? ' ' : '') + p.str; cur.x1 = p.x1;
    } else {
      if (cur) tokens.push(cur);
      cur = { str: p.str, x0: p.x0, x1: p.x1 };
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}
