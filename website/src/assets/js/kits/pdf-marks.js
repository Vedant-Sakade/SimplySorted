// Finds the watermarks that software added to a PDF and stops them being drawn. Works on the page's
// drawing instructions: only painting is taken out, so everything else is left exactly as it was.
import { decoded } from './pdf-read.js';

const SPACE = /[\0\t\n\f\r ]/, END = /[\0\t\n\f\r ()<>[\]{}/%]/;

// Splits drawing instructions into { op, args, start, end }. `text` has one character per byte.
export function operations(text) {
  const out = [];
  let i = 0, args = [], start = -1, depth = 0;
  const word = () => { const from = i++; while (i < text.length && !END.test(text[i])) i++; return text.slice(from, i); };
  while (i < text.length) {
    const c = text[i], from = i;
    if (SPACE.test(c)) { i++; continue; }
    if (c === '%') { while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++; continue; }
    if (start < 0) start = from;
    if (c === '(') {
      for (let open = 0; i < text.length; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '(') open++;
        else if (text[i] === ')' && !--open) break;
      }
      args.push(text.slice(from, ++i));
    } else if (c === '<' && text[i + 1] === '<') { depth++; i += 2; args.push('<<'); }
    else if (c === '>' && text[i + 1] === '>') { depth--; i += 2; args.push('>>'); }
    else if (c === '<') { const end = text.indexOf('>', i); i = end < 0 ? text.length : end + 1; args.push(text.slice(from, i)); }
    else if (c === '[') { depth++; i++; args.push(c); }
    else if (c === ']') { depth--; i++; args.push(c); }
    else {
      const token = word();
      if (depth > 0 || /^[/+\-.\d]|^(true|false|null)$/.test(token)) { args.push(token); continue; }
      if (token === 'ID') { // a picture written into the page: skip its bytes, up to EI
        const end = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
        end.lastIndex = i + 1;
        i = end.exec(text) ? end.lastIndex : text.length;
      }
      out.push({ op: token, args, start, end: i });
      args = []; start = -1;
    }
  }
  return out;
}

const times = ([a, b, c, d, e, f], [A, B, C, D, E, F]) => [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
const slanted = ([a, b]) => { const turn = Math.abs(Math.atan2(b, a) * 180 / Math.PI) % 90; return turn > 12 && turn < 78; };
const TEXT = new Set(['Tj', 'TJ', "'", '"']), PATHS = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*']);

export async function remover(doc, L, choose = {}) {
  const { PDFName, PDFDict, PDFRef } = L;
  const look = (dict, key) => dict?.lookup?.(PDFName.of(key));
  const dictOf = o => o instanceof PDFDict ? o : o?.dict;
  const says = value => value?.decodeText?.() ?? String(value ?? '');
  const isMark = value => String(value ?? '') === '/Watermark';
  // A layer, or a set of layers, whose name calls it a watermark.
  const layer = oc => !!oc && (/water\s*mark/i.test(says(look(oc, 'Name'))) || [look(oc, 'OCGs')].flat().some(o => o && [o, ...(o.asArray?.() || [])].some(r => /water\s*mark/i.test(says(look(doc.context.lookup(r), 'Name'))))));
  const tagged = xobject => layer(look(xobject, 'OC')) || isMark(look(look(look(xobject, 'PieceInfo'), 'ADBE_CompoundType'), 'Private'));

  // Rewrites one set of instructions; returns null when nothing in it was a watermark.
  function clean(text, resources, state, seen) {
    const part = (kind, name) => look(look(resources, kind), name.slice(1));
    const cuts = [], stack = [], marks = [];
    let { ctm, alpha } = state, tm = [1, 0, 0, 1, 0, 0], mode = 0, found = 0;
    const cut = (o, instead = ' ') => { cuts.push([o.start, o.end, instead]); found++; };
    for (const o of operations(text)) {
      const { op, args } = o, marked = marks.some(Boolean), faint = choose.faint && alpha > 0 && alpha < .9;
      const numbers = () => args.map(Number);
      if (op === 'q') stack.push([ctm, alpha, mode]);
      else if (op === 'Q') [ctm, alpha, mode] = stack.pop() || [ctm, alpha, mode];
      else if (op === 'cm') ctm = times(numbers(), ctm);
      else if (op === 'gs') { const ca = look(part('ExtGState', args[0]), 'ca'); if (ca) alpha = ca.asNumber(); }
      else if (op === 'BT') tm = [1, 0, 0, 1, 0, 0];
      else if (op === 'Tm') tm = numbers();
      else if (op === 'Tr') mode = Number(args[0]);
      else if (op === 'BMC') marks.push(false);
      else if (op === 'BDC') {
        const [tag, name] = args, properties = args.length === 2 ? part('Properties', name) : null;
        marks.push(tag === '/OC' ? layer(properties) : tag === '/Artifact' && (isMark(look(properties, 'Subtype')) || /\/Subtype\s*\/Watermark\b/.test(args.join(' '))));
      } else if (op === 'EMC') marks.pop();
      else if (TEXT.has(op)) {
        // Invisible writing is the searchable layer of a scan, not a watermark.
        if (mode !== 3 && (marked || faint || (choose.slanted && slanted(times(tm, ctm))))) cut(o, op === "'" || op === '"' ? ' T* ' : ' ');
      } else if (op === 'Do') {
        const ref = look(resources, 'XObject')?.get(PDFName.of(args[0].slice(1))), target = part('XObject', args[0]), dict = dictOf(target);
        if (marked || faint || tagged(dict)) cut(o);
        else if (String(look(dict, 'Subtype')) === '/Form' && ref instanceof PDFRef && !seen.has(ref)) {
          // Stamping tools often wrap the mark in a little drawing of its own; look inside it.
          seen.add(ref);
          const matrix = look(dict, 'Matrix')?.asArray().map(n => n.asNumber()) || [1, 0, 0, 1, 0, 0];
          const inner = clean(latin(decoded(L, target)), look(dict, 'Resources') || resources, { ctm: times(matrix, ctm), alpha }, seen);
          if (inner) { rewrite(ref, dict, inner.text); found += inner.found; }
        }
      } else if (op === 'BI' || op === 'ID' || op === 'sh') { if (marked || faint) cut(o); }
      else if (PATHS.has(op)) { if (marked) cut(o, ' n '); }
    }
    if (!cuts.length) return found ? { text, found } : null;
    let out = '', at = 0;
    for (const [from, to, instead] of cuts) { out += text.slice(at, from) + instead; at = to; }
    return { text: out + text.slice(at), found };
  }
  const latin = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return s; };
  const bytes = text => Uint8Array.from(text, c => c.charCodeAt(0));
  const stream = (text, keep) => {
    const made = doc.context.flateStream(bytes(text));
    for (const [key, value] of keep?.entries() || []) if (!['/Length', '/Filter', '/DecodeParms'].includes(String(key))) made.dict.set(key, value);
    return made;
  };
  const rewrite = (ref, dict, text) => doc.context.assign(ref, stream(text, dict));

  let found = 0, changed = 0;
  const seen = new Set();
  for (const page of doc.getPages()) {
    let here = 0;
    const contents = page.node.Contents();
    const parts = contents?.asArray ? contents.asArray().map(r => doc.context.lookup(r)) : contents ? [contents] : [];
    const result = clean(parts.map(s => latin(decoded(L, s))).join('\n'), page.node.Resources(), { ctm: [1, 0, 0, 1, 0, 0], alpha: 1 }, seen);
    if (result) { page.node.set(PDFName.of('Contents'), doc.context.register(stream(result.text))); here += result.found; }
    // Watermarks, and stamps if asked, can also sit on top of the page as notes.
    const notes = page.node.Annots();
    for (let i = (notes?.size() || 0) - 1; i >= 0; i--) {
      const kind = String(look(doc.context.lookupMaybe(notes.get(i), PDFDict), 'Subtype'));
      if (kind === '/Watermark' || (choose.stamps && kind === '/Stamp')) { notes.remove(i); here++; }
    }
    found += here; if (here) changed++;
  }
  return { found, changed };
}
