// A small page setter: paragraphs, lists, tables, code and pictures flowed onto pages.
import { pdfLib, typesetter, writeAt, SHEETS, MM } from './pdfcore.js';

export const run = (text, style) => ({ text, ...style });
export const para = (runs, style) => ({ kind: 'text', runs: typeof runs === 'string' ? [run(runs)] : runs, ...style });
export const HEADINGS = [2, 1.55, 1.28, 1.12, 1, .92];
export const heading = (level, runs, style) => para(runs, { scale: HEADINGS[level - 1] || 1, bold: true, before: .7, after: .35, keep: true, ...style });

// Characters that look the same in a plainer form.
const tidy = text => text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
  .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ').replace(/[\u2010\u2011\u2212]/g, '-')
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060\ufeff]/g, '').normalize('NFC');

export async function setPages(blocks, { sheet = 'a4', landscape = false, size = [], margin = 20, base = 11, family = 'sans', font: own = null, numbers = false, page: custom = null } = {}) {
  const L = await pdfLib(), { PDFDocument, rgb, PDFName, PDFString } = L;
  const doc = await PDFDocument.create(), type = await typesetter(doc, family, own);
  let [W, H] = custom || SHEETS[sheet].slice(1);
  if (landscape && !custom) [W, H] = [H, W];
  const edge = margin * MM, width = W - edge * 2, bottom = edge + (numbers ? 14 : 0);
  if (width < 60 || H - edge - bottom < 60) throw new Error('The margins leave no room on the page.');
  const ink = rgb(.1, .12, .11), faint = rgb(.62, .66, .63), shade = rgb(.94, .95, .93), blue = rgb(.1, .3, .62);
  let page = null, y = 0, fresh = true, pictures = 0;
  const newPage = () => { page = doc.addPage([W, H]); y = H - edge; fresh = true; };
  const room = need => { if (!page || (y - need < bottom && !fresh)) newPage(); };

  async function pieces(runs, block) {
    const out = [];
    for (const r of runs) {
      const font = await type.font(r.bold || block.bold, r.italic || block.italic, r.mono || block.mono ? 'mono' : family);
      const px = base * (block.scale || 1) * (r.mono && !block.mono ? .92 : 1);
      for (const t of tidy(r.text).match(/\n|[ ]+|[^ \n]+/g) || []) {
        if (t === '\n') { out.push({ br: true, px }); continue; }
        type.check(font, t);
        out.push({ t, font, px, w: font.widthOfTextAtSize(t, px), space: t[0] === ' ', link: r.link });
      }
    }
    return out;
  }
  // Greedy line breaking; a word wider than the line is cut where it has to be.
  function wrap(list, limit, keepSpaces) {
    const lines = [];
    let line = [], used = 0, px = 0, wrapped = false;
    const end = soft => { while (line.length && line.at(-1).space && soft) used -= line.pop().w; lines.push({ parts: line, w: used, px }); line = []; used = 0; wrapped = soft; };
    for (const piece of list) {
      if (piece.br) { px ||= piece.px; end(false); px = 0; continue; }
      if (piece.space && !line.length && (wrapped || !keepSpaces)) continue;
      if (used + piece.w <= limit) { line.push(piece); used += piece.w; px = Math.max(px, piece.px); continue; }
      if (piece.space) { end(true); px = 0; continue; }
      // Words made of several styles stay together when they can.
      const tail = [];
      while (line.length && !line.at(-1).space) { const p = line.pop(); used -= p.w; tail.unshift(p); }
      if (!line.length) { line = tail; used = tail.reduce((n, p) => n + p.w, 0); tail.length = 0; }
      if (line.length && (tail.length || line.at(-1).space)) { end(true); line = tail; used = tail.reduce((n, p) => n + p.w, 0); px = Math.max(0, ...tail.map(p => p.px)); }
      let rest = piece;
      while (used + rest.w > limit) {
        const chars = [...rest.t];
        let n = 0;
        while (n < chars.length && used + rest.font.widthOfTextAtSize(chars.slice(0, n + 1).join(''), rest.px) <= limit) n++;
        if (!n && line.length) { end(true); px = 0; continue; }
        n = Math.max(1, n);
        const head = chars.slice(0, n).join(''), left = chars.slice(n).join('');
        line.push({ ...rest, t: head, w: rest.font.widthOfTextAtSize(head, rest.px) }); used += line.at(-1).w; px = Math.max(px, rest.px);
        if (!left) { rest = null; break; }
        end(true); px = 0;
        rest = { ...rest, t: left, w: rest.font.widthOfTextAtSize(left, rest.px) };
      }
      if (rest) { line.push(rest); used += rest.w; px = Math.max(px, rest.px); }
    }
    if (line.length || !lines.length) lines.push({ parts: line, w: used, px: px || list.at(-1)?.px || 0 });
    return lines;
  }
  function drawLine(line, x, top, px) {
    let at = x;
    const by = top - px * .92;
    for (const p of line.parts) {
      if (!p.space) page.drawText(p.t, { x: at, y: by, size: p.px, font: p.font, color: p.link ? blue : ink });
      if (p.link && /^(https?:|mailto:)/i.test(p.link)) {
        const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [at, by - 2, at + p.w, by + p.px], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(p.link.replace(/[()\\\s]|[^\x00-\x7f]/gu, c => c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c))) } }));
        const list = page.node.Annots();
        if (list) list.push(note); else page.node.set(PDFName.of('Annots'), doc.context.obj([note]));
      }
      at += p.w;
    }
  }

  async function text(block) {
    const px = base * (block.scale || 1), lead = px * (block.leading || 1.38), indent = (block.indent || 0) * base * 1.6 + (block.quote ? base * 1.2 : 0);
    const marker = block.marker ? await type.font(false, false) : null;
    const gutter = block.marker ? Math.max(base * 1.6, marker.widthOfTextAtSize(type.check(marker, tidy(block.marker)), px) + base * .5) : 0;
    const lines = wrap(await pieces(block.runs, block), width - indent - gutter, block.keepSpaces);
    if (!fresh) y -= (block.before || 0) * px;
    room(lead * (block.keep ? Math.min(lines.length, 3) + 1.5 : 1));
    for (const [i, line] of lines.entries()) {
      const high = Math.max(lead, line.px * 1.3);
      room(high);
      if (block.shade) page.drawRectangle({ x: edge + indent - 4, y: y - high, width: width - indent + 8, height: high + .5, color: shade });
      if (block.quote) page.drawRectangle({ x: edge + indent - base * .9, y: y - high, width: 2, height: high, color: faint });
      if (marker && !i) page.drawText(tidy(block.marker), { x: edge + indent, y: y - px * .92, size: px, font: marker, color: ink });
      const spare = width - indent - gutter - line.w;
      drawLine(line, edge + indent + gutter + (block.align === 'center' ? spare / 2 : block.align === 'right' ? spare : 0), y - (high - lead) / 4, Math.max(px, line.px));
      y -= high; fresh = false;
    }
    y -= (block.after ?? .55) * px;
  }

  async function table(block) {
    const cols = Math.max(0, ...block.rows.map(r => r.length));
    if (!cols) return;
    const pad = 4, lengths = Array.from({ length: cols }, (_, c) => Math.min(60, Math.max(4, ...block.rows.map(r => (r[c] || []).reduce((n, x) => n + x.text.length, 0)))));
    const total = lengths.reduce((a, b) => a + b, 0), widths = lengths.map(n => width * n / total);
    if (widths.some(w => w < pad * 2 + base)) throw new Error(`A table with ${cols} columns is too wide for this page. Turn the page sideways or make the text smaller.`);
    const rule = at => page.drawLine({ start: { x: edge, y: at }, end: { x: edge + width, y: at }, thickness: .5, color: faint });
    for (const [r, row] of block.rows.entries()) {
      const head = r === 0 && block.head;
      const cells = [];
      for (let c = 0; c < cols; c++) cells.push(wrap(await pieces(row[c] || [run('')], { bold: head, scale: .92 }), widths[c] - pad * 2));
      const lead = base * 1.25, count = Math.max(...cells.map(x => x.length));
      room(lead * Math.min(count, 3) + pad * 2);
      rule(y);
      y -= pad;
      for (let n = 0; n < count; n++) {
        if (y - lead < bottom) { newPage(); rule(y); y -= pad; }
        let x = edge;
        for (let c = 0; c < cols; c++) { if (cells[c][n]) drawLine(cells[c][n], x + pad, y, base * .92); x += widths[c]; }
        y -= lead; fresh = false;
      }
      y -= pad;
      rule(y);
    }
    y -= base * .8;
  }

  async function picture(block) {
    let image;
    try { image = block.data[0] === 0x89 ? await doc.embedPng(block.data) : await doc.embedJpg(block.data); }
    catch { return; }
    const wanted = block.width || image.width * .75, tall = wanted * image.height / image.width;
    const s = Math.min(1, width / wanted, (H - edge - bottom) / tall), w = wanted * s, h = tall * s;
    room(h);
    page.drawImage(image, { x: edge + (block.align === 'center' ? (width - w) / 2 : 0), y: y - h, width: w, height: h });
    y -= h + base * .6; fresh = false; pictures++;
  }

  // Name every missing letter at once, before any page is made.
  const every = list => list.flatMap(b => b.kind === 'code' ? [b.text] : b.kind === 'table' ? b.rows.flat(2).map(r => r.text) : (b.runs || []).map(r => r.text).concat(b.marker || []));
  type.check(await type.font(), tidy(every(blocks).join('')));
  for (const block of blocks) {
    if (block.kind === 'break') { if (page) newPage(); else newPage(); continue; }
    if (!page) newPage();
    if (block.kind === 'text') await text(block);
    else if (block.kind === 'code') await text(para([run(block.text)], { mono: true, shade: true, keepSpaces: true, scale: .88, leading: 1.35, after: .8 }));
    else if (block.kind === 'table') await table(block);
    else if (block.kind === 'image') await picture(block);
    else if (block.kind === 'rule') { room(base * 1.6); page.drawLine({ start: { x: edge, y: y - base * .4 }, end: { x: edge + width, y: y - base * .4 }, thickness: .7, color: faint }); y -= base * 1.4; }
  }
  if (!page) newPage();
  if (numbers) {
    const font = await type.font(), all = doc.getPages();
    for (const [i, p] of all.entries()) await writeAt(p, font, `${i + 1} / ${all.length}`, { at: 'bc', size: 9, margin: Math.max(12, edge * .5), color: rgb(.35, .38, .36) });
  }
  return { doc, pictures };
}
