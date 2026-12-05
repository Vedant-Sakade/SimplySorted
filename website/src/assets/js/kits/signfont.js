// The fonts built into PDF readers have no ₹, ₩ or ₦. This makes a tiny extra font holding
// just the signs a document needs, drawn from the outlines in this site's own web fonts.
// It is a real font with a character map, so the sign can still be selected, copied and searched.
import { lib } from './lib.js';

export const PDF_SIGNS = new Set('₹₨₩₽₺₫₦₱₴₸₮₭₲₵₡₼₾');
const SOURCES = { figtree: ['figtree-ext.woff2', 'figtree/files/figtree-latin-ext-wght-normal.woff2'], bricolage: ['bricolage-ext.woff2', 'bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2'] };

async function bytes([served, installed]) {
  if (typeof window === 'undefined') {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(new URL(`../../../../node_modules/@fontsource-variable/${installed}`, import.meta.url)));
  }
  const answer = await fetch(new URL(`../../vendor/fonts/${served}`, import.meta.url));
  if (!answer.ok) throw new Error('The currency sign could not be loaded. Check the connection and try again.');
  return new Uint8Array(await answer.arrayBuffer());
}

// Font outlines to PDF drawing commands. PDF has only cubic curves, so quadratic ones are raised.
function draws(commands) {
  let x = 0, y = 0;
  const n = v => Math.round(v * 100) / 100;
  return commands.map(({ command, args: a }) => {
    if (command === 'closePath') return 'h';
    if (command === 'quadraticCurveTo') { const [cx, cy, ex, ey] = a, out = `${n(x + (cx - x) * 2 / 3)} ${n(y + (cy - y) * 2 / 3)} ${n(ex + (cx - ex) * 2 / 3)} ${n(ey + (cy - ey) * 2 / 3)} ${n(ex)} ${n(ey)} c`; x = ex; y = ey; return out; }
    [x, y] = a.slice(-2);
    return `${a.map(n).join(' ')} ${command === 'moveTo' ? 'm' : command === 'lineTo' ? 'l' : 'c'}`;
  }).join('\n');
}

// weight: 'plain' or 'bold'. Returns { width(sign, size), draw(page, sign, x, y, size, color) }.
export async function signFont(pdflib, doc, signs, weight = 'plain') {
  const fontkit = await lib('fontkit');
  const order = weight === 'bold' ? ['bricolage'] : ['figtree', 'bricolage'];
  const faces = [];
  for (const name of order) faces.push(fontkit.create(await bytes(SOURCES[name])));
  const glyphs = [...signs].map(sign => {
    const face = faces.find(f => f.hasGlyphForCodePoint(sign.codePointAt(0)));
    if (!face) throw new Error(`The PDF fonts cannot draw ${sign}. Use “Print or save as PDF” instead.`);
    const glyph = face.glyphForCodePoint(sign.codePointAt(0)), k = 1000 / face.unitsPerEm, box = glyph.bbox;
    return { sign, width: Math.round(glyph.advanceWidth * k), box: [box.minX, box.minY, box.maxX, box.maxY].map(v => Math.round(v * k)), path: draws(glyph.path.commands.map(c => ({ command: c.command, args: c.args.map(v => v * k) }))) };
  });
  const { context } = doc;
  const stream = text => context.register(context.flateStream(text));
  const edge = i => (i < 2 ? Math.min : Math.max)(...glyphs.map(g => g.box[i]));
  const hex = (n, width) => n.toString(16).toUpperCase().padStart(width, '0');
  const map = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${glyphs.length} beginbfchar\n${glyphs.map((g, i) => `<${hex(i + 1, 2)}> <${hex(g.sign.codePointAt(0), 4)}>`).join('\n')}\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
  const procs = context.obj({});
  glyphs.forEach((g, i) => procs.set(pdflib.PDFName.of(`s${i + 1}`), stream(`${g.width} 0 ${g.box.join(' ')} d1\n${g.path}\nf`)));
  const font = context.register(context.obj({
    Type: 'Font', Subtype: 'Type3', FontBBox: [edge(0), edge(1), edge(2), edge(3)], FontMatrix: [.001, 0, 0, .001, 0, 0],
    CharProcs: procs, Encoding: { Type: 'Encoding', Differences: [1, ...glyphs.map((_, i) => `s${i + 1}`)] },
    FirstChar: 1, LastChar: glyphs.length, Widths: glyphs.map(g => g.width), Resources: {}, ToUnicode: stream(map),
  }));
  const keys = new WeakMap();
  const at = sign => glyphs.findIndex(g => g.sign === sign);
  return {
    width: (sign, size) => glyphs[at(sign)].width * size / 1000,
    draw(page, sign, x, y, size, color) {
      if (!keys.has(page)) keys.set(page, page.node.newFontDictionary('Sign', font));
      page.pushOperators(pdflib.pushGraphicsState(), pdflib.setFillingColor(color), pdflib.beginText(), pdflib.setFontAndSize(keys.get(page), size), pdflib.moveText(x, y), pdflib.showText(pdflib.PDFHexString.of(hex(at(sign) + 1, 2))), pdflib.endText(), pdflib.popGraphicsState());
    },
  };
}
