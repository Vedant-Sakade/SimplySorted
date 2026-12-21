// Looking inside PDFs, and turning their pages into other things.
import { num, sel, range, check, color, whole, plural } from './f.js';
import { pdf, one, many, pageField, pdfLib, reader, viewerLib, pageLines, pagesOf, made, named, toBlob, MM } from './pdfcore.js';
import { lockOf, unlock } from './pdfcrypt.js';
import { canvasOf, brush, blobOf, delivered } from './imagekit.js';
import { baseName, size, uniqueName } from '../ui.js';

const read = async f => new Uint8Array(await f.arrayBuffer());
const yes = v => v ? 'Yes' : 'No';

// The file in a form the editing library can walk: a file with only restrictions is opened first.
async function inside(f) {
  const bytes = await read(f), L = await pdfLib(), lock = await lockOf(bytes);
  let plain = bytes;
  if (lock) {
    try { plain = (await unlock(bytes)).bytes; }
    catch { throw new Error(`${f.name} needs its password. Open it with Unlock PDF first.`); }
  }
  try { return { L, bytes, lock, doc: await L.PDFDocument.load(plain, { updateMetadata: false }) }; }
  catch { throw new Error(`${f.name} could not be read as a PDF. It may be damaged.`); }
}
const lookup = (L, dict, key) => dict?.lookup?.(L.PDFName.of(key));
const nameOf = value => value ? String(value).replace(/^\//, '').replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : '';
const dictOf = (L, o) => o instanceof L.PDFDict ? o : o?.dict instanceof L.PDFDict ? o.dict : null;
export function decoded(L, stream) {
  try { return stream instanceof L.PDFRawStream ? L.decodePDFRawStream(stream).decode() : stream.getContents(); }
  catch { return new Uint8Array(0); }
}

const PAPER = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8], ['B5', 176, 250], ['Executive', 184.2, 266.7], ['16:9 slide', 190.5, 338.7], ['4:3 slide', 190.5, 254]];
export const paperName = (w, h) => PAPER.find(([, a, b]) => Math.abs(Math.min(w, h) - a) < 2 && Math.abs(Math.max(w, h) - b) < 2)?.[0] || 'Custom';
async function pageSizes(doc) {
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), view = page.getViewport({ scale: page.userUnit || 1 });
    const w = view.width / MM, h = view.height / MM;
    out.push({ n, w, h, pw: view.width, ph: view.height, paper: paperName(w, h), way: Math.abs(w - h) < .5 ? 'Square' : w > h ? 'Landscape' : 'Portrait', turn: page.rotate });
    page.cleanup();
  }
  return out;
}
async function dated(text) {
  if (!text) return null;
  const d = (await viewerLib()).PDFDateString.toDateObject(text);
  return d ? d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : text;
}
const outlineRows = (items, depth = 0, out = []) => { for (const i of items || []) { out.push([depth + 1, i.title]); outlineRows(i.items, depth + 1, out); } return out; };

async function inspect(v) {
  const bytes = await read(v.files), lock = await lockOf(bytes);
  let doc;
  try { doc = await reader(bytes); }
  catch (error) {
    if (!lock) throw error;
    return { headline: ['Locked', 'This PDF needs its password, so only the lock can be seen.'], rows: [['File size', size(bytes.length)], ['Lock', lock.label]] };
  }
  const { info } = await doc.getMetadata(), pages = await pageSizes(doc);
  const [attached, outline, scripts, marks] = await Promise.all([doc.getAttachments(), doc.getOutline(), doc.getJSActions(), doc.getMarkInfo()]);
  const kinds = [...new Set(pages.map(p => `${p.paper === 'Custom' ? `${p.w.toFixed(0)} × ${p.h.toFixed(0)} mm` : p.paper} ${p.way.toLowerCase()}`))];
  const rows = [['Pages', doc.numPages], ['File size', size(bytes.length)], ['PDF version', info.PDFFormatVersion], ['Page size', kinds.length > 3 ? `${kinds.length} different sizes` : kinds.join(', ')]];
  for (const [label, value] of [['Title', info.Title], ['Author', info.Author], ['Subject', info.Subject], ['Keywords', info.Keywords], ['Made with', info.Creator], ['Written by', info.Producer], ['Created', await dated(info.CreationDate)], ['Changed', await dated(info.ModDate)], ['Language', info.Language]]) if (value) rows.push([label, String(value)]);
  rows.push(['Lock', lock ? `${lock.label} (opens without a password)` : 'None'], ['Fillable form', yes(info.IsAcroFormPresent || info.IsXFAPresent)], ['Digital signature field', yes(info.IsSignaturesPresent)], ['Attached files', attached ? Object.keys(attached).length : 0], ['Bookmarks', outlineRows(outline).length], ['Scripts inside', yes(scripts)], ['Tagged for screen readers', yes(marks?.Marked)], ['Fast web view', yes(info.IsLinearized)]);
  return { rows, after: info.IsSignaturesPresent ? 'A signature field is present. Whether the signature is valid is not checked here.' : undefined };
}

async function structure(v) {
  const { L, doc, bytes, lock } = await inside(v.files), raw = new TextDecoder('latin1').decode(bytes);
  const types = new Map(), filters = new Map();
  let streams = 0;
  const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const objects = doc.context.enumerateIndirectObjects();
  for (const [, o] of objects) {
    const dict = dictOf(L, o);
    if (o instanceof L.PDFStream) {
      streams++;
      const f = lookup(L, dict, 'Filter');
      for (const one of f instanceof L.PDFArray ? f.asArray() : f ? [f] : []) bump(filters, nameOf(one));
    }
    const type = nameOf(lookup(L, dict, 'Type')), sub = nameOf(lookup(L, dict, 'Subtype'));
    bump(types, !dict ? (o instanceof L.PDFArray ? 'Lists' : 'Single values') : type === 'XObject' || sub === 'Image' || sub === 'Form' ? (sub === 'Image' ? 'Pictures' : 'Reusable drawings') : type || (o instanceof L.PDFStream ? 'Unnamed streams' : 'Unnamed dictionaries'));
  }
  const view = await reader(lock ? (await unlock(bytes)).bytes : bytes), marks = outlineRows(await view.getOutline());
  return {
    rows: [['Objects', objects.length], ['Streams', streams], ['Packed object groups', (raw.match(/\/Type\s*\/ObjStm/g) || []).length], ['Times saved on top of itself', Math.max(0, (raw.match(/%%EOF/g) || []).length - 1)], ['Index style', /\/Type\s*\/XRef/.test(raw) ? 'Compressed stream' : 'Plain table'], ['Compression used', [...filters].map(([k, n]) => `${k} ×${n}`).join(', ') || 'None'], ['Bookmarks', marks.length]],
    table: { head: ['Kind of object', 'Count'], rows: [...types].sort((a, b) => b[1] - a[1]), name: 'objects.csv' },
    text: marks.length ? marks.map(([d, t]) => `${'  '.repeat(d - 1)}${t}`).join('\n') : undefined, name: 'bookmarks.txt',
  };
}

async function weigh(v) {
  const { L, doc, bytes, lock } = await inside(v.files), context = doc.context, role = new Map();
  const mark = (ref, kind) => { if (ref instanceof L.PDFRef && !role.has(ref)) role.set(ref, kind); };
  for (const page of doc.getPages()) {
    const c = page.node.get(L.PDFName.of('Contents'));
    for (const ref of context.lookup(c) instanceof L.PDFArray ? context.lookup(c).asArray() : [c]) mark(ref, 'Page drawing instructions');
  }
  for (const [, o] of context.enumerateIndirectObjects()) {
    const dict = dictOf(L, o);
    if (!dict) continue;
    for (const key of ['FontFile', 'FontFile2', 'FontFile3']) mark(dict.get(L.PDFName.of(key)), 'Fonts');
    mark(dict.get(L.PDFName.of('ToUnicode')), 'Fonts');
  }
  const totals = new Map(), biggest = [];
  for (const [ref, o] of context.enumerateIndirectObjects()) {
    if (!(o instanceof L.PDFStream)) continue;
    const length = o.getContentsSize(), type = nameOf(lookup(L, o.dict, 'Type')), sub = nameOf(lookup(L, o.dict, 'Subtype'));
    const kind = sub === 'Image' ? 'Pictures' : role.get(ref) || (sub === 'Form' ? 'Reusable drawings' : type === 'Metadata' ? 'Hidden XML details' : type === 'EmbeddedFile' ? 'Attached files' : lookup(L, o.dict, 'N') ? 'Colour profiles' : 'Other streams');
    totals.set(kind, (totals.get(kind) || 0) + length);
    biggest.push([length, kind, sub === 'Image' ? `${lookup(L, o.dict, 'Width')} × ${lookup(L, o.dict, 'Height')} picture` : kind.toLowerCase()]);
  }
  const used = [...totals.values()].reduce((a, b) => a + b, 0), whole = lock ? Math.max(bytes.length, used) : bytes.length;
  totals.set('Everything else (structure and index)', Math.max(0, whole - used));
  const table = [...totals].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, size(n), `${(n / whole * 100).toFixed(1)}%`]);
  return { rows: [['File size', size(bytes.length)], ['Pages', doc.getPageCount()], ...biggest.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([n, , label], i) => [`Largest part ${i + 1}`, `${size(n)}, ${label}`])], table: { head: ['What', 'Size', 'Share'], rows: table, name: 'size.csv' } };
}

async function fonts(v) {
  const { L, doc } = await inside(v.files), found = new Map(), done = new Set();
  const visit = (resources, page) => {
    const list = lookup(L, resources, 'Font');
    for (const [, ref] of list?.entries?.() || []) {
      const font = doc.context.lookup(ref);
      if (!(font instanceof L.PDFDict)) continue;
      const kind = nameOf(lookup(L, font, 'Subtype'));
      const deeper = kind === 'Type0' ? lookup(L, font, 'DescendantFonts')?.lookup(0) : font;
      const descriptor = lookup(L, deeper, 'FontDescriptor');
      const embedded = kind === 'Type3' || ['FontFile', 'FontFile2', 'FontFile3'].some(k => descriptor?.has(L.PDFName.of(k)));
      const full = nameOf(lookup(L, font, 'BaseFont')) || '(unnamed)', subset = /^[A-Z]{6}\+/.test(full), name = full.replace(/^[A-Z]{6}\+/, '');
      const key = `${name}|${kind}|${embedded}|${subset}`;
      if (!found.has(key)) found.set(key, { name, kind: kind === 'Type0' ? `${nameOf(lookup(L, deeper, 'Subtype'))} (Type0)` : kind, embedded, subset, pages: new Set() });
      found.get(key).pages.add(page);
    }
    for (const [, ref] of lookup(L, resources, 'XObject')?.entries?.() || []) {
      const x = doc.context.lookup(ref), mark = `${ref} ${page}`;
      if (x?.dict && nameOf(lookup(L, x.dict, 'Subtype')) === 'Form' && !done.has(mark)) { done.add(mark); visit(lookup(L, x.dict, 'Resources'), page); }
    }
  };
  doc.getPages().forEach((p, i) => visit(p.node.Resources(), i + 1));
  if (!found.size) return { headline: ['No fonts', 'This document holds no fonts. It is probably made of pictures, such as a scan.'] };
  const list = [...found.values()];
  const { formatRanges } = await import('../pdfkit.js');
  return { rows: [['Fonts', list.length], ['Not packed into the file', list.filter(f => !f.embedded).length]], table: { head: ['Font', 'Type', 'Packed in', 'Only used letters', 'Pages'], rows: list.map(f => [f.name, f.kind, yes(f.embedded), yes(f.subset), formatRanges(f.pages)]), name: 'fonts.csv' } };
}

async function colours(v) {
  const { L, doc } = await inside(v.files), context = doc.context, pictures = new Map(), drawing = new Map();
  const bump = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);
  const describe = value => {
    const o = context.lookup(value);
    if (o instanceof L.PDFName) return nameOf(o);
    if (!(o instanceof L.PDFArray)) return 'Not stated';
    const family = nameOf(o.get(0));
    if (family === 'ICCBased') { const n = Number(String(lookup(L, o.lookup(1)?.dict, 'N'))); return `ICC profile (${n === 4 ? 'CMYK' : n === 1 ? 'grey' : 'RGB'})`; }
    if (family === 'Indexed') return `Palette of ${describe(o.get(1))}`;
    if (family === 'Separation') return `Spot colour: ${nameOf(o.get(1))}`;
    return family;
  };
  const content = [];
  for (const page of doc.getPages()) {
    const c = page.node.Contents();
    content.push(...(c instanceof L.PDFArray ? c.asArray().map(r => context.lookup(r)) : c ? [c] : []));
    for (const [, ref] of lookup(L, page.node.Resources(), 'ColorSpace')?.entries?.() || []) bump(drawing, describe(ref), 0);
  }
  for (const [, o] of context.enumerateIndirectObjects()) {
    if (!(o instanceof L.PDFStream)) continue;
    const sub = nameOf(lookup(L, o.dict, 'Subtype'));
    if (sub === 'Image') bump(pictures, String(lookup(L, o.dict, 'ImageMask')) === 'true' ? 'Stencil (one colour)' : describe(o.dict.get(L.PDFName.of('ColorSpace'))));
    else if (sub === 'Form') { content.push(o); for (const [, ref] of lookup(L, lookup(L, o.dict, 'Resources'), 'ColorSpace')?.entries?.() || []) bump(drawing, describe(ref), 0); }
  }
  for (const stream of content) {
    const code = new TextDecoder('latin1').decode(decoded(L, stream)).replace(/\bBI\b[\s\S]*?\bEI\b/g, ' ').replace(/\((?:\\[\s\S]|[^\\()])*\)/g, ' ').replace(/<[0-9a-fA-F\s]*>/g, ' ');
    for (const [, op] of code.matchAll(/(?<=[\s\]])(rg|RG|g|G|k|K)(?=\s|$)/g)) bump(drawing, { rg: 'DeviceRGB', g: 'DeviceGray', k: 'DeviceCMYK' }[op.toLowerCase()]);
  }
  const names = [...new Set([...pictures.keys(), ...drawing.keys()])];
  if (!names.length) return { headline: ['Plain black', 'No colour settings were found. Anything drawn is in the default black.'] };
  return { rows: [['Uses CMYK', yes(names.some(n => /CMYK/.test(n)))], ['Uses spot colours', yes(names.some(n => /Spot|DeviceN/.test(n)))]], table: { head: ['Colour space', 'Pictures', 'Drawing steps'], rows: names.map(n => [n, pictures.get(n) || 0, drawing.get(n) || (drawing.has(n) ? 'Declared' : 0)]), name: 'colours.csv' } };
}

async function version(v) {
  const { L, doc, bytes } = await inside(v.files);
  const header = /%PDF-(\d\.\d)/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 1024)))?.[1] || 'unknown';
  const override = nameOf(lookup(L, doc.catalog, 'Version'));
  const effective = override && override > header ? override : header;
  const meta = lookup(L, doc.catalog, 'Metadata'), xmp = meta ? new TextDecoder().decode(decoded(L, meta)) : '';
  const claim = (prefix, label) => { const part = new RegExp(`${prefix}:part(?:>|=["'])(\\d)`).exec(xmp)?.[1]; if (!part) return null; const level = new RegExp(`${prefix}:conformance(?:>|=["'])([A-Za-z])`).exec(xmp)?.[1] || ''; return `${label}-${part}${level.toLowerCase()}`; };
  const standards = [claim('pdfaid', 'PDF/A'), claim('pdfuaid', 'PDF/UA'), /GTS_PDFXVersion/.test(xmp) ? 'PDF/X' : null].filter(Boolean);
  const year = { '1.0': 1993, 1.1: 1996, 1.2: 1996, 1.3: 2000, 1.4: 2001, 1.5: 2003, 1.6: 2004, 1.7: 2006, '2.0': 2017 }[effective];
  return { headline: [`PDF ${effective}`, year ? `A version first published in ${year}.` : 'An unusual version number.'], rows: [['Written at the top of the file', header], ...(override ? [['Declared inside', override]] : []), ['Standards claimed', standards.join(', ') || 'None']], after: standards.length ? 'A claim is what the file says about itself; it is not verified here.' : undefined };
}

async function attachments(v) {
  const doc = await reader(v.files), found = [], taken = new Set();
  const add = (file, from) => {
    if (!file?.content) return;
    const name = uniqueName(String(file.filename || 'attachment').split(/[\\/]/).pop().replace(/[\u0000-\u001f]/g, '') || 'attachment', taken);
    found.push({ name, blob: new Blob([file.content]), note: `${size(file.content.length)}${from}` });
  };
  for (const file of Object.values(await doc.getAttachments() || {})) add(file, '');
  for (let n = 1; n <= doc.numPages; n++) for (const a of await (await doc.getPage(n)).getAnnotations()) if (a.subtype === 'FileAttachment') add(a.file, `, pinned to page ${n}`);
  if (!found.length) return { headline: ['No attachments', 'There are no files tucked inside this PDF.'] };
  return { headline: [found.length, found.length === 1 ? 'attached file' : 'attached files'], files: found, zipName: `${baseName(v.files.name)}-attachments.zip`, after: 'Attached files can be anything, including programs. Open only ones you trust.' };
}

const countWords = text => [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].filter(s => s.isWordLike).length;
async function wordCount(v) {
  const doc = await reader(v.files), chosen = pagesOf(v.pages, doc.numPages), rows = [];
  let words = 0, characters = 0, tight = 0, empty = 0;
  for (const i of chosen) {
    const text = (await pageLines(doc, i + 1)).map(l => l.text).join('\n'), w = countWords(text);
    words += w; characters += text.replace(/\n/g, '').length; tight += text.replace(/\s/g, '').length; empty += text.trim() ? 0 : 1;
    rows.push([i + 1, w, text.replace(/\n/g, '').length]);
  }
  return { headline: [words, words === 1 ? 'word' : 'words'], rows: [['Characters', characters], ['Characters without spaces', tight], ['Pages counted', chosen.length], ['Reading time', words ? `About ${Math.max(1, Math.round(words / 230))} min` : 'None']], table: { head: ['Page', 'Words', 'Characters'], rows, name: 'words.csv' }, note: empty ? `${plural(empty, 'page')} had no text. Scanned pages are pictures; use OCR to read them.` : undefined };
}

/* to a web page */
const escape = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function linesToHtml(pages, title) {
  const weight = new Map();
  for (const line of pages.flat()) weight.set(Math.round(line.size), (weight.get(Math.round(line.size)) || 0) + line.text.length);
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
  const level = s => s > body * 1.6 ? 'h1' : s > body * 1.28 ? 'h2' : s > body * 1.12 ? 'h3' : 'p';
  const sections = pages.map((lines, i) => {
    const out = [];
    let last = null;
    for (const line of lines) {
      const tag = level(line.size);
      if (last && last.tag === tag && last.y - line.y < line.size * 1.75 && last.y > line.y) last.text += ` ${line.text.trim()}`;
      else out.push(last = { tag, text: line.text.trim(), y: line.y });
      last.y = line.y;
    }
    return `<section aria-label="Page ${i + 1}">\n${out.map(b => `<${b.tag}>${escape(b.text)}</${b.tag}>`).join('\n')}\n</section>`;
  });
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escape(title)}</title>\n<style>body{font:17px/1.6 system-ui,sans-serif;max-width:42rem;margin:2rem auto;padding:0 1rem}section+section{border-top:1px solid #ccc;margin-top:2rem}</style>\n</head>\n<body>\n${sections.join('\n')}\n</body>\n</html>\n`;
}
async function toHtml(v) {
  const doc = await reader(v.files), pages = [];
  for (const i of pagesOf(v.pages, doc.numPages)) pages.push(await pageLines(doc, i + 1));
  if (!pages.some(p => p.length)) throw new Error('There is no text to take out. Scanned pages are pictures; use OCR to read them.');
  const html = linesToHtml(pages, baseName(v.files.name));
  return { rows: [['Pages', pages.length]], html, files: [{ name: `${baseName(v.files.name)}.html`, blob: new Blob([html], { type: 'text/html' }) }], after: 'Words and headings are carried over. Pictures, tables, columns and styling are not.' };
}

/* drawing pages */
export async function draw(doc, number, scale, background = '#ffffff') {
  const page = await doc.getPage(number), viewport = page.getViewport({ scale });
  const canvas = canvasOf(viewport.width, viewport.height);
  await page.render({ canvasContext: brush(canvas), viewport, background }).promise;
  page.cleanup();
  return canvas;
}
const DPI = [['72', '72 dpi (screen)'], ['150', '150 dpi (good)'], ['220', '220 dpi'], ['300', '300 dpi (print)']];
const toPictures = (id, format, label) => pdf(id, 'file-image', `PDF to ${label}`, `Turn each page into a ${label} picture.`, {
  browserOnly: true,
  fields: [one(), pageField(), sel('dpi', 'Sharpness', DPI, '150'), ...(format === 'png' ? [] : [range('quality', 'Quality, %', 90, 40, 100, 1)])],
  manual: true, button: 'Make pictures',
  run: async (v, ctx) => {
    const doc = await reader(v.files), chosen = pagesOf(v.pages, doc.numPages), out = [];
    if (chosen.length > 300) throw new Error('That is more than 300 pages. Choose a shorter range.');
    for (const [n, i] of chosen.entries()) {
      await ctx.step(n, chosen.length, `Drawing page ${i + 1}…`);
      const canvas = await draw(doc, i + 1, Number(v.dpi) / 72);
      const blob = await blobOf(canvas, format, v.quality || 92);
      out.push({ name: `${baseName(v.files.name)}-page-${String(i + 1).padStart(String(doc.numPages).length, '0')}.${format}`, blob, note: `${canvas.width} × ${canvas.height}, ${size(blob.size)}` });
      canvas.width = canvas.height = 0;
    }
    return delivered(out, { zip: `${baseName(v.files.name)}-pages.zip`, rows: [['Pages', out.length]] });
  },
});

async function screenshot(v) {
  const doc = await reader(v.files), n = whole(v.page, 'the page number', 1, doc.numPages);
  const page = await draw(doc, n, Number(v.dpi) / 72), pad = v.style === 'plain' ? 0 : Math.round(page.width * .06);
  const canvas = canvasOf(page.width + pad * 2, page.height + pad * 2), g = brush(canvas);
  if (pad) { g.fillStyle = v.back; g.fillRect(0, 0, canvas.width, canvas.height); }
  if (v.style === 'shadow') { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = pad * .7; g.shadowOffsetY = pad * .2; }
  g.drawImage(page, pad, pad);
  const blob = await blobOf(canvas, v.format);
  return delivered([{ name: `${baseName(v.files.name)}-page-${n}.${v.format}`, blob }], { rows: [['Size', `${canvas.width} × ${canvas.height}, ${size(blob.size)}`]] });
}

async function pictures(v, ctx) {
  const doc = await reader(v.files), { OPS } = await viewerLib(), seen = new Set(), out = [];
  const least = whole(v.min, 'the smallest size', 1, 10000);
  for (let n = 1; n <= doc.numPages; n++) {
    await ctx.step(n - 1, doc.numPages, `Looking at page ${n}…`);
    const page = await doc.getPage(n), list = await page.getOperatorList();
    for (const [i, fn] of list.fnArray.entries()) {
      if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject) continue;
      const arg = list.argsArray[i][0];
      const image = typeof arg === 'string' ? await new Promise(done => (arg.startsWith('g_') ? page.commonObjs : page.objs).get(arg, done)) : arg;
      if (!image || image.width < least || image.height < least) continue;
      const canvas = canvasOf(image.width, image.height), g = brush(canvas);
      if (image.bitmap) g.drawImage(image.bitmap, 0, 0);
      else {
        const data = g.createImageData(image.width, image.height), d = data.data, s = image.data;
        if (image.kind === 3) d.set(s);
        else if (image.kind === 2) for (let a = 0, b = 0; a < d.length; a += 4, b += 3) { d[a] = s[b]; d[a + 1] = s[b + 1]; d[a + 2] = s[b + 2]; d[a + 3] = 255; }
        else { const row = (image.width + 7) >> 3; for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) { const on = s[y * row + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0, a = (y * image.width + x) * 4; d[a] = d[a + 1] = d[a + 2] = on; d[a + 3] = 255; } }
        g.putImageData(data, 0, 0);
      }
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', g.getImageData(0, 0, canvas.width, canvas.height).data))).join();
      if (!seen.has(hash)) {
        seen.add(hash);
        out.push({ name: `page-${n}-picture-${out.length + 1}.png`, blob: await blobOf(canvas, 'png'), note: `${canvas.width} × ${canvas.height}, page ${n}` });
      }
      canvas.width = canvas.height = 0;
    }
    page.cleanup();
  }
  if (!out.length) throw new Error('No pictures were found in this document. Drawings made of lines are not pictures; use PDF to PNG for those.');
  return delivered(out, { zip: `${baseName(v.files.name)}-pictures.zip`, rows: [['Pictures found', out.length]] });
}

async function deleteBlank(v, ctx) {
  const { L, doc: editable } = await inside(v.files), doc = await reader(v.files), blank = [];
  for (let n = 1; n <= doc.numPages; n++) {
    await ctx.step(n - 1, doc.numPages, `Checking page ${n}…`);
    if ((await pageLines(doc, n)).length) continue;
    const canvas = await draw(doc, n, .6), data = brush(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    let marked = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114 < 225) marked++;
    if (marked / (data.length / 4) * 100 <= v.limit) blank.push(n);
  }
  if (!blank.length) return { headline: ['No blank pages', 'Nothing was removed.'] };
  if (blank.length === doc.numPages) throw new Error('Every page looks blank, so nothing was removed.');
  const out = await L.PDFDocument.create(), keep = editable.getPageIndices().filter(i => !blank.includes(i + 1));
  for (const page of await out.copyPages(editable, keep)) out.addPage(page);
  const { formatRanges } = await import('../pdfkit.js');
  return made(await toBlob(out), named(v.files, 'no-blanks'), [['Removed', `${plural(blank.length, 'page')}: ${formatRanges(new Set(blank))}`], ['Pages left', keep.length]]);
}

export function lineChanges(a, b) {
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; }
    else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) out.push(`- ${a[i++]}`);
    else out.push(`+ ${b[j++]}`);
  }
  return out;
}
async function compare(v, ctx) {
  const [a, b] = [await reader(v.a), await reader(v.b)], count = Math.max(a.numPages, b.numPages), rows = [], files = [], report = [];
  if (count > 200) throw new Error('Documents over 200 pages are too long to compare here.');
  for (let n = 1; n <= count; n++) {
    await ctx.step(n - 1, count, `Comparing page ${n}…`);
    if (n > a.numPages || n > b.numPages) { rows.push([n, n > a.numPages ? 'Only in the second' : 'Only in the first', '', '']); continue; }
    const [ta, tb] = [(await pageLines(a, n)).map(l => l.text), (await pageLines(b, n)).map(l => l.text)];
    const changes = ta.length * tb.length > 4e6 ? ['(too much text to compare line by line)'] : lineChanges(ta, tb);
    const [ca, cb] = [await draw(a, n, 1), await draw(b, n, 1)];
    const w = Math.max(ca.width, cb.width), h = Math.max(ca.height, cb.height);
    const [x, y] = [ca, cb].map(c => { const full = canvasOf(w, h), g = brush(full); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(c, 0, 0); return g.getImageData(0, 0, w, h); });
    let different = 0;
    for (let i = 0; i < y.data.length; i += 4) {
      if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 30) { different++; y.data[i] = 214; y.data[i + 1] = 40; y.data[i + 2] = 40; }
      else for (let c = 0; c < 3; c++) y.data[i + c] = 255 - (255 - y.data[i + c]) * .35;
    }
    const share = different / (w * h) * 100, same = !different && !changes.length;
    rows.push([n, same ? 'Same' : 'Different', changes.length ? plural(changes.length, 'line') : 'None', different ? `${share < .01 ? '<0.01' : share.toFixed(2)}%` : 'None']);
    if (changes.length) report.push(`Page ${n}`, ...changes, '');
    if (different) { const marked = canvasOf(w, h); brush(marked).putImageData(y, 0, 0); files.push({ name: `page-${n}-differences.png`, blob: await blobOf(marked, 'png'), note: `Page ${n}, changes in red` }); }
  }
  const changed = rows.filter(r => r[1] !== 'Same').length;
  return { headline: changed ? [changed, `of ${count} pages differ`] : ['Identical', 'Every page looks the same and has the same text.'], table: { head: ['Page', 'Result', 'Text lines changed', 'Area changed'], rows, name: 'comparison.csv' }, text: report.length ? report.join('\n') : undefined, name: 'text-changes.txt', files: files.length ? files : undefined, zipName: 'differences.zip' };
}

async function presentation(root, def) {
  const { el, dropZone } = await import('../ui.js');
  let doc = null, current = 1, turn = 0, started = 0, ticking = null;
  const stage = el('div', { class: 'slides', tabindex: 0, 'aria-label': 'Slide', hidden: true });
  const count = el('output', { class: 'slides-count' }), clock = el('span', { class: 'slides-clock' }, '0:00');
  const status = el('p', { class: 'status', role: 'status' });
  const button = (label, onclick) => el('button', { class: 'button button-small', type: 'button', onclick }, label);
  const surface = el('div', { class: 'slides-page' });
  const bar = el('div', { class: 'row slides-bar' }, button('Previous', () => go(current - 1)), count, button('Next', () => go(current + 1)), button('Black screen', () => { surface.hidden = !surface.hidden; }), button('Full screen', () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.()), clock);
  stage.append(surface, bar);
  async function show() {
    const mine = ++turn, page = await doc.getPage(current), base = page.getViewport({ scale: 1 });
    const full = document.fullscreenElement === stage;
    const wide = full ? window.innerWidth : stage.clientWidth - 2, high = full ? window.innerHeight - 70 : Math.min(window.innerHeight * .65, 700);
    const scale = Math.min(wide / base.width, high / base.height), dense = Math.min(3, window.devicePixelRatio || 1);
    const canvas = await draw(doc, current, scale * dense);
    if (mine !== turn) return;
    canvas.style.width = `${canvas.width / dense}px`; canvas.style.height = `${canvas.height / dense}px`;
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Page ${current}`);
    surface.replaceChildren(canvas); surface.hidden = false;
    count.textContent = `${current} / ${doc.numPages}`;
  }
  function go(n) {
    if (!doc) return;
    current = Math.max(1, Math.min(doc.numPages, n));
    if (!started) { started = Date.now(); ticking = setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500); }
    show();
  }
  stage.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 }[e.key];
    if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;
    if (step) { e.preventDefault(); go(current + step); }
    else if (e.key === 'Home') go(1);
    else if (e.key === 'End') go(doc?.numPages);
    else if (e.key === 'b' || e.key === '.') surface.hidden = !surface.hidden;
  });
  surface.addEventListener('click', e => go(current + (e.offsetX < surface.clientWidth / 4 ? -1 : 1)));
  document.addEventListener('fullscreenchange', () => doc && show());
  window.addEventListener('resize', () => doc && show());
  const zone = dropZone(root, { title: 'Drop a PDF of your slides', multiple: false, accept: def.accept, onFiles: async files => {
    status.textContent = ''; delete status.dataset.error;
    try { doc = await reader(files[0]); current = 1; clearInterval(ticking); started = 0; clock.textContent = '0:00'; stage.hidden = false; await show(); stage.focus(); }
    catch (error) { status.textContent = error.message; status.dataset.error = ''; stage.hidden = true; doc = null; }
  } });
  root.append(zone, status, stage, el('p', { class: 'hint' }, 'Arrow keys or space to move, B for a black screen. Click the page to go on, its left edge to go back.'));
}

export default [
  pdf('pdf-inspector', 'search', 'PDF inspector', 'Everything a PDF says about itself, in one list.', { fields: [one()], run: inspect }),
  pdf('pdf-page-counter', 'sigma', 'PDF page counter', 'Count the pages of many PDFs at once.', {
    fields: [many()],
    run: async (v, ctx) => {
      const rows = [];
      let total = 0;
      for (const [i, f] of v.files.entries()) {
        await ctx.step(i, v.files.length, `Reading ${i + 1} of ${v.files.length}…`);
        try { const doc = await reader(f); rows.push([f.name, doc.numPages, size(f.size)]); total += doc.numPages; await doc.destroy?.(); }
        catch (error) { rows.push([f.name, /password/i.test(error.message) ? 'Locked' : 'Not readable', size(f.size)]); }
      }
      return { headline: [total, `pages in ${plural(v.files.length, 'file')}`], table: { head: ['File', 'Pages', 'Size'], rows, name: 'page-counts.csv' } };
    },
  }),
  pdf('pdf-page-dimensions', 'ruler', 'PDF page sizes', 'The size and direction of every page.', {
    fields: [one()],
    run: async v => {
      const pages = await pageSizes(await reader(v.files)), kinds = new Set(pages.map(p => `${p.w.toFixed(0)}×${p.h.toFixed(0)}`));
      return { rows: [['Pages', pages.length], ['Different sizes', kinds.size]], table: { head: ['Page', 'Width, mm', 'Height, mm', 'Points', 'Paper', 'Direction', 'Turned'], rows: pages.map(p => [p.n, p.w.toFixed(1), p.h.toFixed(1), `${p.pw.toFixed(0)} × ${p.ph.toFixed(0)}`, p.paper, p.way, `${p.turn}°`]), name: 'page-sizes.csv' } };
    },
  }),
  pdf('pdf-version', 'tag', 'PDF version', 'Which PDF version a file uses, and any standards it claims.', { fields: [one()], run: version }),
  pdf('pdf-fonts', 'type', 'PDF fonts', 'List the fonts inside, and whether they travel with the file.', { fields: [one()], run: fonts }),
  pdf('pdf-attachments', 'paperclip', 'PDF attachments', 'Find and save files tucked inside a PDF.', { fields: [one()], run: attachments }),
  pdf('pdf-color-space', 'palette', 'PDF colour check', 'See whether a file uses RGB, CMYK, grey or spot colours.', { fields: [one()], run: colours }),
  pdf('pdf-structure', 'network', 'PDF structure', 'The objects, compression and bookmarks that make up a file.', { fields: [one()], run: structure }),
  pdf('pdf-size-analyzer', 'chart-pie', 'PDF size analyser', 'Find out what makes a PDF heavy.', { fields: [one()], run: weigh }),
  pdf('pdf-word-counter', 'whole-word', 'PDF word counter', 'Count words and characters, page by page.', { fields: [one(), pageField()], run: wordCount }),
  pdf('pdf-to-html', 'globe', 'PDF to HTML', 'Turn the text of a PDF into a simple web page.', { fields: [one(), pageField()], manual: true, button: 'Make the web page', run: toHtml }),

  toPictures('pdf-to-jpg', 'jpg', 'JPG'),
  toPictures('pdf-to-png', 'png', 'PNG'),
  toPictures('pdf-to-webp', 'webp', 'WebP'),
  pdf('pdf-screenshot', 'camera', 'PDF page snapshot', 'A presentable picture of one page, with a soft frame.', {
    browserOnly: true,
    fields: [one(), num('page', 'Page', 1), sel('dpi', 'Sharpness', DPI, '150'), sel('style', 'Frame', [['shadow', 'Shadow'], ['border', 'Plain border'], ['plain', 'None']]), color('back', 'Around the page', '#dfe8da'), sel('format', 'Save as', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']])],
    manual: true, button: 'Take the picture', run: screenshot,
  }),
  pdf('pdf-images', 'images', 'Extract pictures from PDF', 'Save the photos and graphics inside a PDF.', { browserOnly: true, fields: [one(), num('min', 'Skip pictures smaller than, pixels', 16)], manual: true, button: 'Find pictures', run: pictures }),
  pdf('pdf-delete-blank', 'file-x', 'Delete blank pages', 'Find empty pages, such as from a scanner, and drop them.', { browserOnly: true, fields: [one(), range('limit', 'Still blank with this much marked, %', .2, 0, 3, .05)], manual: true, button: 'Remove blank pages', run: deleteBlank }),
  pdf('pdf-compare', 'git-compare', 'Compare PDFs', 'See what changed between two versions, in words and on the page.', { browserOnly: true, fields: [one('First version', 'a'), one('Second version', 'b')], manual: true, button: 'Compare', run: compare }),
  pdf('pdf-presentation', 'presentation', 'Present a PDF', 'Show a PDF as full-screen slides, with a timer.', { mount: presentation }),
];
