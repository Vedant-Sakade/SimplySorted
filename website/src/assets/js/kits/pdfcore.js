// Shared steps of the PDF tools. Works in the browser and, for tests, in Node.
import { tool, file, line, num, sel } from './f.js';
import { lib } from './lib.js';
import { parseRanges } from '../pdfkit.js';
import { baseName, size } from '../ui.js';

export const PDF = '.pdf,application/pdf';
export const pdf = (id, icon, name, desc, more) => tool(id, 'pdf', icon, name, desc, { accept: PDF, ...more });
export const one = (label = 'Drop a PDF', id = 'files') => file(id, label, PDF);
export const many = (label = 'Drop PDFs') => file('files', label, PDF, { multiple: true });
export const pageField = (label = 'Pages') => line('pages', label, 'all', { hint: 'all, odd, even, last, or like 1-3, 7' });

export const pdfLib = () => lib('pdflib');
export const MM = 72 / 25.4;

export async function load(f) {
  const { PDFDocument } = await pdfLib();
  const bytes = new Uint8Array(await f.arrayBuffer());
  try { return await PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (error) {
    if (/encrypt/i.test(error.message)) throw new Error(`${f.name} is protected with a password. Open it with Unlock PDF first.`);
    throw new Error(`${f.name} could not be read as a PDF. It may be damaged or not a PDF at all.`);
  }
}
export const toBlob = async (doc, options) => new Blob([await doc.save({ addDefaultPage: false, ...options })], { type: 'application/pdf' });
export const made = (blob, name, rows, more = {}) => ({ rows: [...(rows || []), ['File size', size(blob.size)]], files: [{ name, blob }], ...more });
export const named = (f, suffix) => `${baseName(f.name)}-${suffix}.pdf`;

// "all", "odd", "even", "last" or "1-3, 7" into page positions counted from zero.
export function pagesOf(text, count) {
  const t = String(text).trim().toLowerCase();
  const every = Array.from({ length: count }, (_, i) => i);
  if (!t || t === 'all') return every;
  if (t === 'odd') return every.filter(i => i % 2 === 0);
  if (t === 'even') return every.filter(i => i % 2 === 1);
  const set = parseRanges(t.replace(/\blast\b/g, String(count)).replace(/\bfirst\b/g, '1'), count);
  if (!set?.size) throw new Error(`“${text}” does not name pages between 1 and ${count}. Write it like 1-3, 7.`);
  return [...set].sort((a, b) => a - b).map(n => n - 1);
}

/* reading with PDF.js */
export async function viewerLib() {
  if (typeof window === 'undefined') return import('pdfjs-dist/legacy/build/pdf.mjs');
  return (await import('../pdfkit.js')).pdfjs();
}
export async function reader(source, password) {
  const pdfjs = await viewerLib();
  const data = source instanceof Uint8Array ? source.slice() : new Uint8Array(await source.arrayBuffer());
  const base = typeof window === 'undefined' ? new URL('../../../../node_modules/pdfjs-dist/', import.meta.url).pathname.replace(/%20/g, ' ') : '/assets/vendor/pdfjs/';
  try {
    return await pdfjs.getDocument({ data, password, cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}standard_fonts/`, isEvalSupported: false, verbosity: 0 }).promise;
  } catch (error) {
    if (error?.name === 'PasswordException') throw new Error(password ? 'That password is not right.' : 'This PDF needs a password. Open it with Unlock PDF first.');
    throw new Error('This file could not be read as a PDF.');
  }
}
// The text of one page, as lines from top to bottom, each with its type size.
export async function pageLines(doc, number) {
  const page = await doc.getPage(number), content = await page.getTextContent();
  const lines = [];
  let current = null;
  for (const item of content.items) {
    if (!item.str && !item.hasEOL) continue;
    const y = item.transform[5], high = Math.abs(item.transform[3]) || item.height;
    if (!current || Math.abs(y - current.y) > Math.max(2, current.size * .4)) { current = { y, size: high, text: '', end: null }; lines.push(current); }
    const x = item.transform[4];
    if (current.end !== null && x - current.end > current.size * .25 && !/\s$/.test(current.text) && !/^\s/.test(item.str)) current.text += ' ';
    current.text += item.str; current.size = Math.max(current.size, item.str.trim() ? high : 0);
    current.end = x + item.width;
    if (item.hasEOL) current.end = null;
  }
  page.cleanup();
  return lines.map(l => ({ ...l, text: l.text.replace(/\s+$/, '') })).filter(l => l.text.trim());
}
export const pageText = async (doc, number) => (await pageLines(doc, number)).map(l => l.text).join('\n');

/* placing things on a page the way a reader sees it, whatever its rotation and crop */
export function frame(page) {
  const box = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360;
  const { x, y, width: W, height: H } = box, sideways = turn % 180 !== 0;
  const at = (vx, vy) => turn === 90 ? [x + W - vy, y + vx] : turn === 180 ? [x + W - vx, y + H - vy] : turn === 270 ? [x + vy, y + H - vx] : [x + vx, y + vy];
  return { w: sideways ? H : W, h: sideways ? W : H, turn, at };
}
// Margins as seen on screen, turned into margins of the unrotated page.
export function sides(turn, { left, right, top, bottom }) {
  return turn === 90 ? { left: top, right: bottom, top: right, bottom: left }
    : turn === 180 ? { left: right, right: left, top: bottom, bottom: top }
    : turn === 270 ? { left: bottom, right: top, top: left, bottom: right }
    : { left, right, top, bottom };
}

export const SPOTS = [['bc', 'Bottom middle'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top middle'], ['tr', 'Top right'], ['tl', 'Top left'], ['cc', 'Centre']];
export const spotField = value => sel('at', 'Where', SPOTS, value);
export const rgbOf = async hex => { const { rgb } = await pdfLib(); const n = parseInt(hex.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

/* fonts: the fourteen built into every reader, or one the person brings */
const STANDARD = { sans: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'], serif: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'], mono: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] };
export const FAMILIES = [['sans', 'Sans-serif'], ['serif', 'Serif'], ['mono', 'Typewriter']];
export const fontFile = () => file('font', 'Your own font, for other alphabets (.ttf or .otf, optional)', '.ttf,.otf,font/ttf,font/otf', { optional: true });
export async function typesetter(doc, family = 'sans', own = null) {
  const { StandardFonts } = await pdfLib();
  const cache = new Map();
  let custom = null;
  if (own) {
    doc.registerFontkit(await lib('fontkit'));
    try { custom = await doc.embedFont(new Uint8Array(await own.arrayBuffer()), { subset: true }); }
    catch { throw new Error(`${own.name} could not be used as a font. Choose a .ttf or .otf file.`); }
  }
  const covered = new Map();
  const missing = (font, text) => {
    let set = covered.get(font);
    if (!set) covered.set(font, set = new Set(font.getCharacterSet()));
    return [...new Set([...text].filter(c => c !== '\n' && !set.has(c.codePointAt(0))))];
  };
  return {
    async font(bold = false, italic = false, fam = family) {
      if (custom) return custom;
      const name = STANDARD[fam][(bold ? 1 : 0) + (italic ? 2 : 0)];
      if (!cache.has(name)) cache.set(name, await doc.embedFont(StandardFonts[name]));
      return cache.get(name);
    },
    check(font, text) {
      const bad = missing(font, text);
      if (bad.length) throw new Error(`${custom ? 'Your font has' : 'The built-in fonts have'} no ${bad.slice(0, 12).join(' ')}${bad.length > 12 ? ' …' : ''}. ${custom ? 'Choose a font that does.' : 'Add a font file (.ttf) that has these characters.'}`);
      return text;
    },
  };
}

// Writes one line at a named spot, upright for the reader.
export async function writeAt(page, font, text, { at = 'bc', size: px = 11, margin = 28, color, opacity = 1, angle = 0 }) {
  const { degrees } = await pdfLib(), f = frame(page);
  const w = font.widthOfTextAtSize(text, px), h = font.heightAtSize(px, { descender: false });
  const rad = angle * Math.PI / 180, boxW = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), boxH = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
  const cx = at[1] === 'l' ? margin + boxW / 2 : at[1] === 'r' ? f.w - margin - boxW / 2 : f.w / 2;
  const cy = at[0] === 't' ? f.h - margin - boxH / 2 : at[0] === 'b' ? margin + boxH / 2 : f.h / 2;
  const [x, y] = f.at(cx - (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad), cy - (w / 2) * Math.sin(rad) - (h / 2) * Math.cos(rad));
  page.drawText(text, { x, y, size: px, font, color, opacity, rotate: degrees(f.turn + angle) });
}

// Puts a whole page of one document into a box on another, standing the right way up.
export async function embedUpright(out, pages) {
  const list = [];
  for (const page of pages) {
    const f = frame(page), box = page.getCropBox();
    const emb = page.node.Contents() ? await out.embedPage(page, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height }) : null;
    list.push({ w: f.w, h: f.h, draw: async (target, x, y, sx, sy = sx) => {
      if (!emb) return;
      const { degrees } = await pdfLib();
      const sideways = f.turn % 180 !== 0, xScale = sideways ? sy : sx, yScale = sideways ? sx : sy;
      const W = emb.width * xScale, H = emb.height * yScale;
      const [ax, ay] = f.turn === 90 ? [x, y + W] : f.turn === 180 ? [x + W, y + H] : f.turn === 270 ? [x + H, y] : [x, y];
      target.drawPage(emb, { x: ax, y: ay, xScale, yScale, rotate: degrees(-f.turn) });
    } });
  }
  return list;
}

export const SHEETS = { a4: ['A4', 595.28, 841.89], letter: ['Letter', 612, 792], a3: ['A3', 841.89, 1190.55], a5: ['A5', 419.53, 595.28], legal: ['Legal', 612, 1008], tabloid: ['Tabloid', 792, 1224] };
export const sheetField = (value = 'a4', extra = []) => sel('sheet', 'Paper', [...extra, ...Object.entries(SHEETS).map(([k, [n]]) => [k, n])], value);
