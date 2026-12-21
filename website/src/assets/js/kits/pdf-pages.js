// Changing pages: stamping, reshaping, reordering and cleaning.
import { line, num, sel, check, color, range, date, file, whole, plural } from './f.js';
import { pdf, one, many, pageField, pageText, load, toBlob, made, named, pagesOf, frame, sides, writeAt, typesetter, fontFile, spotField, rgbOf, pdfLib, embedUpright, sheetField, SHEETS, MM, FAMILIES, SPOTS } from './pdfcore.js';
import { baseName, size, uniqueName } from '../ui.js';
import { remover } from './pdf-marks.js';

const textBits = () => [range('size', 'Text size, points', 11, 4, 72, 1, { limit: 200 }), color('colour', 'Colour', '#222a26'), range('margin', 'Distance from the edge, mm', 10, 0, 50, 1, { limit: 200 }), sel('family', 'Lettering', FAMILIES)];
const style = async v => ({ size: whole(Math.round(v.size), 'the text size', 4, 200), margin: v.margin * MM, color: await rgbOf(v.colour) });
const fill = (pattern, values) => pattern.replace(/\{(n|total|date|file|page|pages)\}/g, (_, k) => values[{ page: 'n', pages: 'total' }[k] || k]);
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function writeDate(iso, format) {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) throw new Error('Choose a date.');
  const long = new Date(Date.UTC(y, m - 1, d));
  const pad = n => String(n).padStart(2, '0');
  return format === 'long' ? long.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : format === 'us' ? `${pad(m)}/${pad(d)}/${y}` : format === 'eu' ? `${pad(d)}/${pad(m)}/${y}` : `${y}-${pad(m)}-${pad(d)}`;
}

// Reads a file, stamps the chosen pages, saves.
async function stamped(v, suffix, work) {
  const doc = await load(v.files), pages = doc.getPages(), chosen = pagesOf(v.pages ?? 'all', pages.length);
  const type = await typesetter(doc, v.family, v.font), font = await type.font();
  for (const [n, i] of chosen.entries()) await work({ page: pages[i], index: i, n, total: pages.length, chosen, font, type, doc });
  return made(await toBlob(doc), named(v.files, suffix), [['Pages stamped', `${chosen.length} of ${pages.length}`]]);
}

export function bookletOrder(count) {
  const n = Math.ceil(count / 4) * 4;
  return Array.from({ length: n / 2 }, (_, i) => i % 2 ? [i + 1, n - i] : [n - i, i + 1]);
}
const GRIDS = { 2: [2, 1, true], 4: [2, 2, false], 6: [3, 2, true], 8: [4, 2, true], 9: [3, 3, false], 16: [4, 4, false] };
const mm = (value, name) => { if (!Number.isFinite(value) || value < 0 || value > 1000) throw new Error(`The ${name} has to be between 0 and 1000 mm.`); return value * MM; };
const margins = (v, value = 10) => ['top', 'right', 'bottom', 'left'].map(k => num(k, `${k[0].toUpperCase()}${k.slice(1)}, mm`, value));
const readMargins = v => Object.fromEntries(['top', 'right', 'bottom', 'left'].map(k => [k, mm(v[k], `${k} margin`)]));

/* flattening: draw each note's own appearance into the page, then drop the note */
async function flattenAnnotations(doc) {
  const L = await pdfLib();
  const { PDFName, PDFDict, PDFArray, PDFRawStream, PDFRef, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = L;
  let drawn = 0, kept = 0;
  const context = doc.context;
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const stay = [];
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i), a = context.lookupMaybe(ref, PDFDict);
      if (!a) continue;
      const kind = a.lookup(PDFName.of('Subtype'))?.toString();
      if (kind === '/Link') { stay.push(ref); kept++; continue; }
      const flags = a.lookup(PDFName.of('F'))?.asNumber?.() ?? 0;
      const ap = a.lookupMaybe(PDFName.of('AP'), PDFDict);
      let normal = ap?.get(PDFName.of('N'));
      let target = normal && context.lookup(normal);
      if (target instanceof PDFDict && !(target instanceof PDFRawStream) && !target.contentsSize) { const state = a.get(PDFName.of('AS')); normal = state && target.get(state); target = normal && context.lookup(normal); }
      // Hidden notes and pop-up windows have nothing to leave on the page.
      if (!target?.dict || !(normal instanceof PDFRef) || flags & 34 || kind === '/Popup') continue;
      const rect = a.lookup(PDFName.of('Rect'), PDFArray).asArray().map(x => x.asNumber());
      const numbers = (key, fallback) => target.dict.lookupMaybe(PDFName.of(key), PDFArray)?.asArray().map(x => x.asNumber()) || fallback;
      const [x0, y0, x1, y1] = numbers('BBox', [0, 0, 1, 1]), [m0, m1, m2, m3, m4, m5] = numbers('Matrix', [1, 0, 0, 1, 0, 0]);
      const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m0 * x + m2 * y + m4, m1 * x + m3 * y + m5]);
      const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]), bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
      if (!bw || !bh) continue;
      const rx = Math.min(rect[0], rect[2]), ry = Math.min(rect[1], rect[3]), sx = Math.abs(rect[2] - rect[0]) / bw, sy = Math.abs(rect[3] - rect[1]) / bh;
      target.dict.set(PDFName.of('Type'), PDFName.of('XObject')); target.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
      const key = page.node.newXObject('Flat', normal);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, rx - bx * sx, ry - by * sy), drawObject(key), popGraphicsState());
      drawn++;
    }
    if (stay.length) page.node.set(PDFName.of('Annots'), context.obj(stay)); else page.node.delete(PDFName.of('Annots'));
  }
  return { drawn, kept };
}

export async function stripMetadata(doc) {
  const { PDFName, PDFDict, PDFStream } = await pdfLib(), context = doc.context;
  let removed = 0;
  const info = context.trailerInfo.Info;
  if (info) { const d = context.lookupMaybe(info, PDFDict); if (d) removed += d.keys().length; context.delete(info); context.trailerInfo.Info = undefined; }
  const doomed = new Set();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : object instanceof PDFStream ? object.dict : null;
    if (!dict) continue;
    if (dict.get(PDFName.of('Type')) === PDFName.of('Metadata')) { doomed.add(ref); continue; }
    for (const key of ['Metadata', 'PieceInfo', 'LastModified']) {
      const value = dict.get(PDFName.of(key));
      if (!value) continue;
      if (value.objectNumber) doomed.add(value);
      dict.delete(PDFName.of(key)); removed++;
    }
  }
  for (const ref of doomed) { context.delete(ref); removed++; }
  return removed;
}

export default [
  pdf('pdf-watermark', 'stamp', 'Watermark PDF', 'Stamp a word or a logo across the pages.', {
    fields: [one(), line('text', 'Watermark text', 'CONFIDENTIAL', { wide: true }), file('logo', 'Or a logo picture (PNG or JPG, optional)', '.png,.jpg,.jpeg,image/png,image/jpeg', { optional: true }), sel('at', 'Where', [...SPOTS.slice(6), ...SPOTS.slice(0, 6), ['tile', 'Repeated all over']], 'cc'), range('scale', 'Width, % of the page', 70, 5, 100, 5), range('angle', 'Angle', 45, -90, 90, 1), range('opacity', 'Opacity, %', 18, 3, 100, 1), color('colour', 'Text colour', '#7a1f1f'), sel('family', 'Lettering', FAMILIES), pageField(), fontFile()],
    manual: true, button: 'Add the watermark',
    run: async v => {
      const { degrees } = await pdfLib();
      const text = v.text.trim();
      if (!v.logo && !text) throw new Error('Type a watermark, or add a logo.');
      let logo = null;
      return stamped(v, 'watermarked', async ({ page, font, type, doc }) => {
        const f = frame(page), places = v.at === 'tile' ? [0, 1, 2, 3].flatMap(r => [0, 1, 2].map(c => [(c + .5 + (r % 2 ? .125 : -.125)) / 3, (r + .5) / 4])) : [null];
        const share = v.scale / 100 / (v.at === 'tile' ? 2.8 : 1), rad = v.angle * Math.PI / 180;
        if (v.logo && !logo) {
          const bytes = new Uint8Array(await v.logo.arrayBuffer());
          try { logo = bytes[0] === 0x89 ? await doc.embedPng(bytes) : await doc.embedJpg(bytes); }
          catch { throw new Error(`${v.logo.name} has to be a PNG or JPG picture.`); }
        }
        let px, w, h;
        if (logo) { w = f.w * share; h = w * logo.height / logo.width; }
        else { type.check(font, text); px = f.w * share / font.widthOfTextAtSize(text, 1); w = f.w * share; h = font.heightAtSize(px, { descender: false }); }
        const boxW = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), boxH = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)), edge = 24;
        for (const place of places) {
          const cx = place ? place[0] * f.w : v.at[1] === 'l' ? edge + boxW / 2 : v.at[1] === 'r' ? f.w - edge - boxW / 2 : f.w / 2;
          const cy = place ? place[1] * f.h : v.at[0] === 't' ? f.h - edge - boxH / 2 : v.at[0] === 'b' ? edge + boxH / 2 : f.h / 2;
          const [x, y] = f.at(cx - w / 2 * Math.cos(rad) + h / 2 * Math.sin(rad), cy - w / 2 * Math.sin(rad) - h / 2 * Math.cos(rad));
          const common = { x, y, opacity: v.opacity / 100, rotate: degrees(f.turn + v.angle) };
          if (logo) page.drawImage(logo, { ...common, width: w, height: h }); else page.drawText(text, { ...common, size: px, font, color: await rgbOf(v.colour) });
        }
      });
    },
  }),
  pdf('pdf-watermark-remover', 'eraser', 'Remove PDF watermark', 'Take out the watermarks that PDF software added.', {
    fields: [one(), check('faint', 'See-through text and pictures', true), check('slanted', 'Slanted text, like a diagonal DRAFT', true), check('stamps', 'Stamps and approval marks', false)],
    manual: true, button: 'Remove the watermark', help: 'Anything a program labelled as a watermark always comes out. Writing baked into a scan is part of the picture, so it stays. Work on your own files, or ask the owner first.',
    keywords: 'unwatermark delete draft confidential stamp',
    run: async v => {
      const doc = await load(v.files), { found, changed } = await remover(doc, await pdfLib(), v);
      if (!found) return { note: 'No watermark was found among the things a program adds, so no new file was made. A mark inside a scanned page is out of reach here.' };
      return made(await toBlob(doc), named(v.files, 'no-watermark'), [['Watermark pieces removed', found], ['Pages changed', `${changed} of ${doc.getPageCount()}`]], { after: 'Look through the result before you use it.' });
    },
  }),
  pdf('pdf-page-numbers', 'list-ordered', 'Add page numbers', 'Number the pages, wherever and however you like.', {
    fields: [one(), sel('pattern', 'Looks like', [['{n}', '1'], ['Page {n}', 'Page 1'], ['{n} / {total}', '1 / 12'], ['Page {n} of {total}', 'Page 1 of 12'], ['- {n} -', '- 1 -']]), spotField('bc'), num('start', 'First number', 1), pageField('Number these pages'), ...textBits(), fontFile()],
    manual: true, button: 'Add numbers',
    run: async v => { const start = whole(v.start, 'the first number', 0, 1e7), look = await style(v); return stamped(v, 'numbered', async ({ page, n, chosen, font, type }) => writeAt(page, font, type.check(font, fill(v.pattern, { n: start + n, total: start + chosen.length - 1 })), { ...look, at: v.at })); },
  }),
  pdf('pdf-header-footer', 'panel-top-bottom-dashed', 'Header and footer', 'Add running lines to the top and bottom of every page.', {
    fields: [one(), line('tl', 'Top left', ''), line('tc', 'Top middle', '{file}'), line('tr', 'Top right', ''), line('bl', 'Bottom left', ''), line('bc', 'Bottom middle', 'Page {n} of {total}'), line('br', 'Bottom right', ''), pageField(), ...textBits(), fontFile()],
    manual: true, button: 'Add header and footer', help: 'Use {n} for the page number, {total}, {date} and {file}.',
    run: async v => {
      const spots = ['tl', 'tc', 'tr', 'bl', 'bc', 'br'].filter(k => v[k].trim());
      if (!spots.length) throw new Error('Type something for at least one corner.');
      const look = await style(v), values = { date: isoToday(), file: baseName(v.files.name) };
      return stamped(v, 'with-header', async ({ page, index, total, font, type }) => { for (const at of spots) await writeAt(page, font, type.check(font, fill(v[at], { ...values, n: index + 1, total })), { ...look, at }); });
    },
  }),
  pdf('pdf-add-date', 'calendar-plus', 'Add a date to PDF', 'Stamp a date on the pages of a document.', {
    fields: [one(), date('day', 'Date', ''), sel('format', 'Written as', [['long', '5 December 2026'], ['iso', '2026-12-05'], ['eu', '05/12/2026'], ['us', '12/05/2026']]), line('prefix', 'Words before it', 'Dated'), spotField('tr'), pageField(), ...textBits(), fontFile()],
    manual: true, button: 'Stamp the date',
    run: async v => { const text = `${v.prefix.trim()} ${writeDate(v.day, v.format)}`.trim(), look = await style(v); return stamped(v, 'dated', async ({ page, font, type }) => writeAt(page, font, type.check(font, text), { ...look, at: v.at })); },
  }),
  pdf('pdf-bates', 'hash', 'Bates numbering', 'Number every page of a set of documents in one unbroken run.', {
    fields: [many(), line('prefix', 'Before the number', 'ABC-'), line('suffix', 'After the number', ''), num('digits', 'Digits', 6), num('start', 'Start at', 1), spotField('br'), ...textBits()],
    manual: true, button: 'Number the pages',
    run: async (v, ctx) => {
      let next = whole(v.start, 'the starting number', 0, 1e12);
      const digits = whole(v.digits, 'the number of digits', 1, 15), look = await style(v), out = [], taken = new Set(), rows = [];
      for (const [i, f] of v.files.entries()) {
        await ctx.step(i, v.files.length, `Numbering ${i + 1} of ${v.files.length}…`);
        const doc = await load(f), type = await typesetter(doc, v.family), font = await type.font(), from = next;
        for (const page of doc.getPages()) await writeAt(page, font, type.check(font, `${v.prefix}${String(next++).padStart(digits, '0')}${v.suffix}`), { ...look, at: v.at });
        const label = n => `${v.prefix}${String(n).padStart(digits, '0')}${v.suffix}`;
        rows.push([f.name, label(from), label(next - 1)]);
        out.push({ name: uniqueName(named(f, 'bates'), taken), blob: await toBlob(doc), note: `${label(from)} to ${label(next - 1)}` });
      }
      return { table: { head: ['Document', 'First', 'Last'], rows, name: 'bates-index.csv' }, files: out, zipName: 'numbered.zip' };
    },
  }),

  pdf('pdf-extract-odd-even', 'split-square-vertical', 'Odd and even pages', 'Take only the odd or only the even pages.', {
    fields: [one(), sel('which', 'Keep', [['both', 'Both, as two files'], ['odd', 'Odd pages'], ['even', 'Even pages']])],
    run: async v => {
      const source = await load(v.files), { PDFDocument } = await pdfLib(), count = source.getPageCount(), out = [];
      for (const which of v.which === 'both' ? ['odd', 'even'] : [v.which]) {
        if (which === 'even' && count < 2) continue;
        const doc = await PDFDocument.create(), indices = pagesOf(which, count);
        for (const page of await doc.copyPages(source, indices)) doc.addPage(page);
        out.push({ name: named(v.files, which), blob: await toBlob(doc), note: plural(indices.length, 'page') });
      }
      if (!out.length) throw new Error('This document has only one page, so there are no even pages.');
      return { rows: [['Pages in the original', count]], files: out, zipName: 'odd-even.zip' };
    },
  }),
  pdf('pdf-interleave', 'arrow-left-right', 'Interleave PDFs', 'Weave two documents together page by page, for double-sided scans.', {
    fields: [one('Front pages (first PDF)', 'a'), one('Back pages (second PDF)', 'b'), check('reverse', 'The second PDF was scanned back to front', true)],
    run: async v => {
      const [a, b] = [await load(v.a), await load(v.b)], { PDFDocument } = await pdfLib(), doc = await PDFDocument.create();
      const fronts = await doc.copyPages(a, a.getPageIndices()), backs = await doc.copyPages(b, v.reverse ? b.getPageIndices().reverse() : b.getPageIndices());
      for (let i = 0; i < Math.max(fronts.length, backs.length); i++) for (const p of [fronts[i], backs[i]]) if (p) doc.addPage(p);
      return made(await toBlob(doc), named(v.a, 'interleaved'), [['Pages', doc.getPageCount()]], fronts.length !== backs.length ? { note: `The two have different lengths (${fronts.length} and ${backs.length}). The extra pages are at the end.` } : {});
    },
  }),
  pdf('pdf-n-up', 'grid-2x2', 'Pages per sheet', 'Fit 2, 4 or more pages onto each sheet.', {
    fields: [one(), sel('count', 'Pages on each sheet', Object.keys(GRIDS).map(k => [k, k]), '4'), sheetField(), num('gap', 'Gap, mm', 4), num('edge', 'Outer margin, mm', 8), check('border', 'Thin border round each page', true)],
    manual: true, button: 'Make the sheets',
    run: async v => {
      const source = await load(v.files), { PDFDocument, rgb } = await pdfLib(), doc = await PDFDocument.create();
      const [cols, rows, wide] = GRIDS[v.count], [, pw, ph] = SHEETS[v.sheet], W = wide ? ph : pw, H = wide ? pw : ph;
      const gap = mm(v.gap, 'gap'), edge = mm(v.edge, 'margin'), cw = (W - edge * 2 - gap * (cols - 1)) / cols, ch = (H - edge * 2 - gap * (rows - 1)) / rows;
      if (cw < 10 || ch < 10) throw new Error('The margins leave no room for the pages.');
      const pages = await embedUpright(doc, source.getPages());
      let sheet;
      for (const [i, p] of pages.entries()) {
        const slot = i % (cols * rows);
        if (!slot) sheet = doc.addPage([W, H]);
        const s = Math.min(cw / p.w, ch / p.h), x = edge + (slot % cols) * (cw + gap) + (cw - p.w * s) / 2, y = H - edge - Math.floor(slot / cols) * (ch + gap) - ch + (ch - p.h * s) / 2;
        await p.draw(sheet, x, y, s);
        if (v.border) sheet.drawRectangle({ x, y, width: p.w * s, height: p.h * s, borderColor: rgb(.6, .62, .6), borderWidth: .5 });
      }
      return made(await toBlob(doc), named(v.files, `${v.count}-up`), [['Pages in', pages.length], ['Sheets out', doc.getPageCount()]], { after: 'Links and form fields are not carried onto the sheets.' });
    },
  }),
  pdf('pdf-booklet', 'book-open', 'Make a booklet', 'Reorder pages two to a sheet, ready to print, fold and staple.', {
    fields: [one(), sheetField(), sel('binding', 'Reading direction', [['left', 'Left to right'], ['right', 'Right to left']])],
    manual: true, button: 'Make the booklet', help: 'Print the result double-sided, flipping on the short edge, at 100% size.',
    run: async v => {
      const source = await load(v.files), { PDFDocument } = await pdfLib(), doc = await PDFDocument.create();
      const [, pw, ph] = SHEETS[v.sheet], W = ph, H = pw, half = W / 2;
      const pages = await embedUpright(doc, source.getPages()), order = bookletOrder(pages.length);
      for (const pair of order) {
        const sheet = doc.addPage([W, H]);
        for (const [side, number] of (v.binding === 'right' ? [...pair].reverse() : pair).entries()) {
          const p = pages[number - 1];
          if (!p) continue;
          const s = Math.min(half / p.w, H / p.h);
          await p.draw(sheet, side * half + (half - p.w * s) / 2, (H - p.h * s) / 2, s);
        }
      }
      return made(await toBlob(doc), named(v.files, 'booklet'), [['Pages in', pages.length], ['Printed sides', order.length], ['Sheets of paper', order.length / 2], ['Blank pages added', order.length * 2 - pages.length]]);
    },
  }),
  pdf('pdf-crop', 'crop', 'Crop PDF', 'Trim the edges off pages.', {
    fields: [one(), ...margins(null, 10), pageField()],
    manual: true, button: 'Crop', help: 'Cropping hides the edges. The hidden parts stay inside the file; use Redact PDF to remove things for good.',
    run: async v => {
      const doc = await load(v.files), all = doc.getPages(), cut = readMargins(v), chosen = pagesOf(v.pages, all.length);
      for (const i of chosen) {
        const page = all[i], box = page.getCropBox(), s = sides(frame(page).turn, cut);
        const w = box.width - s.left - s.right, h = box.height - s.top - s.bottom;
        if (w < 5 || h < 5) throw new Error(`Page ${i + 1} is too small for those margins.`);
        page.setCropBox(box.x + s.left, box.y + s.bottom, w, h);
      }
      return made(await toBlob(doc), named(v.files, 'cropped'), [['Pages cropped', chosen.length]]);
    },
  }),
  pdf('pdf-margins', 'frame', 'Add margins', 'Give pages more white space, for notes or binding.', {
    fields: [one(), ...margins(null, 15), sel('mode', 'Paper size', [['grow', 'Grows to make room'], ['keep', 'Stays the same, content shrinks']]), pageField()],
    manual: true, button: 'Add margins',
    run: async v => {
      const source = await load(v.files), add = readMargins(v);
      if (v.mode === 'grow') {
        const all = source.getPages(), chosen = pagesOf(v.pages, all.length);
        for (const i of chosen) {
          const page = all[i], box = page.getCropBox(), s = sides(frame(page).turn, add);
          const next = [box.x - s.left, box.y - s.bottom, box.width + s.left + s.right, box.height + s.top + s.bottom];
          page.setMediaBox(...next); page.setCropBox(...next); page.setBleedBox(...next); page.setTrimBox(...next); page.setArtBox(...next);
        }
        return made(await toBlob(source), named(v.files, 'margins'), [['Pages changed', chosen.length]]);
      }
      const { PDFDocument } = await pdfLib(), doc = await PDFDocument.create(), chosen = new Set(pagesOf(v.pages, source.getPageCount()));
      const upright = await embedUpright(doc, source.getPages()), copies = await doc.copyPages(source, source.getPageIndices());
      for (const [i, p] of upright.entries()) {
        if (!chosen.has(i)) { doc.addPage(copies[i]); continue; }
        const w = p.w - add.left - add.right, h = p.h - add.top - add.bottom;
        if (w < 10 || h < 10) throw new Error(`Page ${i + 1} is too small for those margins.`);
        const s = Math.min(w / p.w, h / p.h), page = doc.addPage([p.w, p.h]);
        await p.draw(page, add.left + (w - p.w * s) / 2, add.bottom + (h - p.h * s) / 2, s);
      }
      return made(await toBlob(doc), named(v.files, 'margins'), [['Pages changed', chosen.size]], { after: 'Links and form fields on shrunk pages are not carried over.' });
    },
  }),
  pdf('pdf-resize', 'scaling', 'Resize PDF pages', 'Put every page on A4, Letter or a size of your own.', {
    fields: [one(), sheetField('a4', [['own', 'My own size']]), num('w', 'My width, mm', 148), num('h', 'My height, mm', 210), sel('turn', 'Direction', [['auto', 'Match each page'], ['portrait', 'Upright'], ['landscape', 'Sideways']]), sel('fit', 'Content', [['contain', 'Fit inside'], ['cover', 'Fill, trimming edges'], ['stretch', 'Stretch to fit']])],
    manual: true, button: 'Resize',
    run: async v => {
      const source = await load(v.files), { PDFDocument } = await pdfLib(), doc = await PDFDocument.create();
      let [pw, ph] = v.sheet === 'own' ? [mm(v.w, 'width'), mm(v.h, 'height')] : SHEETS[v.sheet].slice(1);
      if (pw < 20 || ph < 20) throw new Error('That page size is too small.');
      for (const p of await embedUpright(doc, source.getPages())) {
        const wide = v.turn === 'landscape' || (v.turn === 'auto' && p.w > p.h);
        const W = wide ? Math.max(pw, ph) : Math.min(pw, ph), H = wide ? Math.min(pw, ph) : Math.max(pw, ph), page = doc.addPage([W, H]);
        const sx = W / p.w, sy = H / p.h, s = v.fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
        if (v.fit === 'stretch') await p.draw(page, 0, 0, sx, sy); else await p.draw(page, (W - p.w * s) / 2, (H - p.h * s) / 2, s);
      }
      return made(await toBlob(doc), named(v.files, 'resized'), [['Pages', doc.getPageCount()]], { after: 'Links and form fields are not carried over.' });
    },
  }),
  pdf('pdf-flatten', 'layers-2', 'Flatten PDF', 'Make filled forms and comments a fixed part of the page.', {
    fields: [one(), check('notes', 'Also flatten comments, highlights and drawings', true)],
    manual: true, button: 'Flatten',
    run: async v => {
      const doc = await load(v.files);
      let fields = 0;
      try { const form = doc.getForm(); fields = form.getFields().length; if (fields) form.flatten(); }
      catch (error) { console.warn(error); throw new Error('This form is built in a way that cannot be flattened here.'); }
      const notes = v.notes ? await flattenAnnotations(doc) : { drawn: 0, kept: 0 };
      return made(await toBlob(doc, { updateFieldAppearances: false }), named(v.files, 'flat'), [['Form fields flattened', fields], ['Comments and marks flattened', notes.drawn], ...(notes.kept ? [['Links left as they are', notes.kept]] : [])], !fields && !notes.drawn ? { note: 'There was nothing to flatten in this document.' } : {});
    },
  }),
  pdf('pdf-remove-metadata', 'eraser', 'Remove PDF metadata', 'Strip the author, dates, software names and hidden XML from a PDF.', {
    fields: [one()],
    run: async v => {
      const doc = await load(v.files), removed = await stripMetadata(doc);
      return made(await toBlob(doc, { updateFieldAppearances: false }), named(v.files, 'clean'), [['Hidden entries removed', removed]], { after: 'This clears document details. Details inside pictures on the pages, comments and the pages themselves are not changed.' });
    },
  }),
];
