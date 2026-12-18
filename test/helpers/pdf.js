// A small PDF writer with no dependencies.
// Pages, lines, rectangles, circles and text in the 14 standard PDF fonts.
// Units are PDF points (72 per inch). The origin is the bottom-left corner of the page.

const FONTS = {
  helvetica: 'Helvetica', 'helvetica-bold': 'Helvetica-Bold', times: 'Times-Roman',
  'times-bold': 'Times-Bold', 'times-italic': 'Times-Italic', courier: 'Courier', 'courier-bold': 'Courier-Bold',
};

// Widths of the printable ASCII characters (32 to 126) in thousandths of the font size,
// from the Adobe font metrics for the standard fonts.
const W_HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const W_HELV_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const W_TIMES = [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541];
const W_TIMES_B = [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520];
const W_TIMES_I = [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541];
const WIDTHS = { helvetica: W_HELV, 'helvetica-bold': W_HELV_B, times: W_TIMES, 'times-bold': W_TIMES_B, 'times-italic': W_TIMES_I };

/** Width of `text` in points, set in `font` at `size`. */
export function textWidth(text, font = 'helvetica', size = 12) {
  if (font.startsWith('courier')) return String(text).length * 600 * size / 1000;
  const table = WIDTHS[font] || W_HELV;
  let w = 0;
  for (const ch of String(text)) {
    const c = winAnsi(ch);
    w += (c >= 32 && c <= 126) ? table[c - 32] : 556;
  }
  return w * size / 1000;
}

// Map a character to the WinAnsi code the standard fonts use. Unknown characters become '?'.
const EXTRA = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };
function winAnsi(ch) {
  const c = ch.codePointAt(0);
  if (c < 128) return c;
  if (EXTRA[ch]) return EXTRA[ch];
  if (c >= 160 && c <= 255) return c;
  return 63;
}

function pdfString(text) {
  let out = '(';
  for (const ch of String(text)) {
    const c = winAnsi(ch);
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (c < 32 || c > 126) out += '\\' + c.toString(8).padStart(3, '0');
    else out += String.fromCharCode(c);
  }
  return out + ')';
}

const num = (n) => (Math.round(n * 1000) / 1000).toString();

function colour(c) {
  if (!c) return [0, 0, 0];
  if (Array.isArray(c)) return c;
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

class Page {
  constructor(width, height) { this.width = width; this.height = height; this.ops = []; this.fonts = new Set(); }
  _stroke(o = {}) {
    const [r, g, b] = colour(o.color);
    this.ops.push(`${num(o.width ?? 0.5)} w ${num(r)} ${num(g)} ${num(b)} RG`);
    if (o.dash) this.ops.push(`[${o.dash.map(num).join(' ')}] 0 d`); else this.ops.push('[] 0 d');
  }
  _fill(c) { const [r, g, b] = colour(c); this.ops.push(`${num(r)} ${num(g)} ${num(b)} rg`); }
  line(x1, y1, x2, y2, o = {}) { this._stroke(o); this.ops.push(`${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`); return this; }
  rect(x, y, w, h, o = {}) {
    if (o.fill) this._fill(o.fill);
    if (o.stroke !== false && (o.color || !o.fill)) this._stroke(o);
    const op = o.fill ? (o.stroke === false || !o.color ? 'f' : 'B') : 'S';
    this.ops.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re ${op}`); return this;
  }
  circle(cx, cy, r, o = {}) {
    const k = 0.5523 * r;
    if (o.fill) this._fill(o.fill);
    if (!o.fill || o.color) this._stroke(o);
    this.ops.push(`${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c ` +
      `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c ` +
      `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c ` +
      `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c ${o.fill ? (o.color ? 'B' : 'f') : 'S'}`);
    return this;
  }
  /** Text with its baseline at y. align: left, center or right of x. */
  text(str, x, y, o = {}) {
    const font = o.font || 'helvetica', size = o.size || 12;
    if (!FONTS[font]) throw new Error(`Unknown font ${font}`);
    this.fonts.add(font);
    let tx = x;
    if (o.align === 'center') tx = x - textWidth(str, font, size) / 2;
    if (o.align === 'right') tx = x - textWidth(str, font, size);
    this._fill(o.color);
    this.ops.push(`BT /${fontKey(font)} ${num(size)} Tf ${num(tx)} ${num(y)} Td ${pdfString(str)} Tj ET`);
    return this;
  }
}

const fontKey = (f) => 'F' + Object.keys(FONTS).indexOf(f);

export class PDF {
  constructor(meta = {}) { this.pages = []; this.meta = meta; }
  /** Add a page `width` × `height` points. Optional trim box (for bleed) as [x, y, w, h]. */
  addPage(width, height, opts = {}) { const p = new Page(width, height); p.trim = opts.trim; this.pages.push(p); return p; }

  /** The finished file as bytes. */
  toBytes() {
    const objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(null), pagesId = add(null);
    const used = new Set(this.pages.flatMap((p) => [...p.fonts]));
    const fontIds = {};
    for (const f of used) fontIds[f] = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[f]} /Encoding /WinAnsiEncoding >>`);
    const fontRes = Object.entries(fontIds).map(([f, id]) => `/${fontKey(f)} ${id} 0 R`).join(' ');
    const kids = [];
    for (const p of this.pages) {
      const content = p.ops.join('\n');
      const cId = add(`<< /Length ${byteLength(content)} >>\nstream\n${content}\nendstream`);
      const trim = p.trim ? ` /TrimBox [${p.trim.map(num).join(' ')}] /BleedBox [0 0 ${num(p.width)} ${num(p.height)}]` : '';
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${num(p.width)} ${num(p.height)}]${trim} /Resources << /Font << ${fontRes} >> >> /Contents ${cId} 0 R >>`));
    }
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    const info = add(`<< /Producer ${pdfString(this.meta.producer || 'PDF writer')}${this.meta.title ? ` /Title ${pdfString(this.meta.title)}` : ''} >>`);

    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [];
    objs.forEach((o, i) => { offsets.push(byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = byteLength(out);
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return latin1(out);
  }
}

// Everything we write is Latin-1 (text is escaped to octal), so one byte per character.
function byteLength(s) { return s.length; }
function latin1(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
