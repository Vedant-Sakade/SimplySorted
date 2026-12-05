// Making PDFs out of text, Markdown, web pages, Word documents and slides.
import { area, num, sel, check, file, fromBase64, plural } from './f.js';
import { pdf, made, toBlob, sheetField, fontFile, FAMILIES, MM } from './pdfcore.js';
import { setPages, run, para, heading } from './pdflayout.js';
import { htmlTokens, readXml } from './markup.js';
import { lib } from './lib.js';
import { baseName, binary } from '../ui.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', deg: '°', plusmn: '±', times: '×', divide: '÷', euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶', frac12: '½', frac14: '¼', frac34: '¾', laquo: '«', raquo: '»', larr: '←', rarr: '→', uarr: '↑', darr: '↓', check: '✓', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß', ntilde: 'ñ' };
export const entities = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, name) => {
  if (name[0] !== '#') return NAMED[name] ?? whole;
  const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
const dataPicture = url => {
  const m = /^data:image\/(png|jpe?g);base64,([a-z0-9+/=\s]+)$/i.exec(url || '');
  return m ? fromBase64(m[2]) : null;
};
const BULLETS = ['•', '–', '·'];

/* HTML to blocks */
export function htmlBlocks(source) {
  const blocks = [], skipped = new Set(['head', 'script', 'style', 'svg', 'template', 'noscript', 'iframe', 'select', 'title']);
  const lists = [], styles = { bold: 0, italic: 0, mono: 0 }, links = [];
  let runs = [], style = {}, marker = null, quote = 0, skip = 0, table = null, tableDepth = 0, left = 0;
  const flush = () => {
    if (table) return;
    while (runs.length && !runs.at(-1).text.trim() && !runs.at(-1).text.includes('\n')) runs.pop();
    if (runs.length) {
      runs.at(-1).text = runs.at(-1).text.replace(/ +$/, '');
      blocks.push(para(runs, { ...style, quote: quote > 0, indent: Math.max(0, lists.length - (marker || style.item ? 1 : 0)), marker, ...(lists.length ? { after: .15 } : {}) }));
      marker = null;
    }
    runs = [];
  };
  const add = (text, extra) => {
    const target = table ? table.cell : runs;
    if (!target) return;
    if (!target.length || /[ \n]$/.test(target.at(-1).text)) text = text.replace(/^ +/, '');
    if (text) target.push(run(text, { bold: styles.bold > 0, italic: styles.italic > 0, mono: styles.mono > 0, link: links.at(-1), ...extra }));
  };
  const attr = (raw, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(raw); return m ? entities(m[1] ?? m[2] ?? m[3]) : null; };
  for (const t of htmlTokens(source)) {
    if (skip) { if (t.type === 'open' && skipped.has(t.name) && !t.selfClosed) skip++; else if (t.type === 'close' && skipped.has(t.name)) skip--; continue; }
    if (t.type === 'text') { add(entities(t.raw.replace(/\s+/g, ' '))); continue; }
    if (t.type === 'raw') {
      if (t.name === 'pre') { flush(); const text = entities(t.raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/^\n|\n\s*$/g, ''); if (table) add(text, { mono: true }); else blocks.push({ kind: 'code', text }); }
      continue;
    }
    if (t.type === 'comment') continue;
    const n = t.name, open = t.type === 'open';
    if (open && skipped.has(n)) { if (!t.selfClosed) skip = 1; continue; }
    if (n === 'b' || n === 'strong') styles.bold += open ? 1 : -1;
    else if (n === 'i' || n === 'em') styles.italic += open ? 1 : -1;
    else if (n === 'code' || n === 'kbd' || n === 'samp') styles.mono += open ? 1 : -1;
    else if (n === 'a') { if (open) links.push(attr(t.raw, 'href') || undefined); else links.pop(); }
    else if (n === 'br') add('\n');
    else if (n === 'img') {
      const data = dataPicture(attr(t.raw, 'src'));
      if (data && !table) { flush(); blocks.push({ kind: 'image', data, width: Number(attr(t.raw, 'width')) * .75 || undefined }); }
      else { if (!data) left++; const alt = attr(t.raw, 'alt'); if (alt) add(`[picture: ${alt}]`, { italic: true }); }
    }
    else if (n === 'hr') { flush(); if (!table) blocks.push({ kind: 'rule' }); }
    else if (n === 'table') {
      if (open) { if (!tableDepth++) { flush(); table = { rows: [], cell: null, head: false }; } }
      else if (tableDepth && !--tableDepth) { const rows = table.rows.filter(r => r.length), head = table.head; table = null; if (rows.length) blocks.push({ kind: 'table', rows, head }); }
    }
    else if (n === 'tr') { if (open && table && tableDepth === 1) { table.rows.push([]); table.cell = null; } }
    else if (n === 'td' || n === 'th') { if (open && table && tableDepth === 1) { if (!table.rows.length) table.rows.push([]); table.cell = []; table.rows.at(-1).push(table.cell); if (n === 'th' && table.rows.length === 1) table.head = true; } }
    else if (/^h[1-6]$/.test(n)) { flush(); style = open ? heading(+n[1], []) : {}; delete style.runs; }
    else if (n === 'ul' || n === 'ol') { flush(); if (open) lists.push({ ordered: n === 'ol', next: Number(attr(t.raw, 'start') || 1) }); else lists.pop(); style = {}; }
    else if (n === 'li') {
      flush();
      if (open) { const list = lists.at(-1); marker = list?.ordered ? `${list.next++}.` : BULLETS[Math.min(2, Math.max(0, lists.length - 1))]; style = { item: true }; }
      else { style = {}; marker = null; }
    }
    else if (n === 'blockquote') { flush(); quote += open ? 1 : -1; }
    else if (/^(p|div|section|article|header|footer|main|nav|aside|figure|figcaption|dl|dt|dd|center|form|body|address)$/.test(n)) { if (table) { if (!open) add('\n'); } else { flush(); if (!marker) style = {}; } }
  }
  if (table) blocks.push({ kind: 'table', rows: table.rows.filter(r => r.length), head: table.head }), table = null;
  flush();
  return { blocks, left };
}

/* Markdown to blocks */
export function markdownBlocks(tokens) {
  const blocks = [];
  let left = 0;
  const inline = (list, style = {}, out = []) => {
    for (const t of list || []) {
      if (t.type === 'strong') inline(t.tokens, { ...style, bold: true }, out);
      else if (t.type === 'em') inline(t.tokens, { ...style, italic: true }, out);
      else if (t.type === 'link') inline(t.tokens, { ...style, link: t.href }, out);
      else if (t.type === 'codespan') out.push(run(t.text, { ...style, mono: true }));
      else if (t.type === 'br') out.push(run('\n'));
      else if (t.type === 'image') { const data = dataPicture(t.href); if (data) out.push({ picture: data, text: '' }); else { left++; out.push(run(`[picture: ${entities(t.text || 'no description')}]`, { ...style, italic: true })); } }
      else if (t.type === 'html') { if (/^<br\s*\/?>/i.test(t.raw)) out.push(run('\n')); }
      else if (t.tokens) inline(t.tokens, style, out);
      else out.push(run(entities(t.text ?? t.raw ?? '').replace(/\n/g, ' '), style));
    }
    return out;
  };
  const text = (list, style) => {
    let runs = [];
    for (const r of inline(list)) {
      if (!r.picture) { runs.push(r); continue; }
      if (runs.some(x => x.text.trim())) blocks.push(para(runs, style));
      blocks.push({ kind: 'image', data: r.picture }); runs = [];
    }
    if (runs.some(x => x.text.trim())) blocks.push(para(runs, style));
  };
  const walk = (list, depth = 0, quote = false) => {
    for (const t of list) {
      if (t.type === 'heading') { const h = heading(t.depth, [], { quote }); delete h.runs; text(t.tokens, h); }
      else if (t.type === 'paragraph' || t.type === 'text') text(t.tokens || [t], { quote, indent: depth });
      else if (t.type === 'code') blocks.push({ kind: 'code', text: t.text });
      else if (t.type === 'blockquote') walk(t.tokens, depth, true);
      else if (t.type === 'hr') blocks.push({ kind: 'rule' });
      else if (t.type === 'table') blocks.push({ kind: 'table', head: true, rows: [t.header, ...t.rows].map(r => r.map(c => inline(c.tokens).filter(x => !x.picture))) });
      else if (t.type === 'html') { const inner = htmlBlocks(t.raw); blocks.push(...inner.blocks); left += inner.left; }
      else if (t.type === 'list') for (const [i, item] of t.items.entries()) {
        const marker = `${t.ordered ? `${Number(t.start || 1) + i}.` : BULLETS[Math.min(2, depth)]}${item.task ? (item.checked ? ' [x]' : ' [ ]') : ''}`;
        const [first, ...rest] = item.tokens.filter(x => x.type !== 'space' && x.type !== 'checkbox');
        if (first?.type === 'text' || first?.type === 'paragraph') { text(first.tokens || [first], { marker, indent: depth, quote, after: .15 }); walk(rest, depth + 1, quote); }
        else { blocks.push(para('', { marker, indent: depth, quote, after: .15 })); walk(first ? [first, ...rest] : [], depth + 1, quote); }
      }
    }
  };
  walk(tokens);
  return { blocks, left };
}

/* Word documents */
const attrOf = (node, name) => { const a = node?.attrs.find(x => x.startsWith(`${name}=`)); return a ? entities(a.slice(name.length + 2, -1)) : null; };
const kid = (node, name) => node?.children.find(c => c.name === name);
const kids = (node, name) => node?.children.filter(c => c.name === name) || [];
const find = (nodes, name, out = []) => { for (const n of nodes || []) { if (n.name === name) out.push(n); else find(n.children, name, out); } return out; };
const plain = node => (node?.children || []).map(c => c.text !== undefined ? entities(c.text) : '').join('');
async function unzip(f, kind) {
  const { unzipSync, strFromU8 } = await lib('fflate');
  let files;
  try { files = unzipSync(new Uint8Array(await f.arrayBuffer())); } catch { throw new Error(`${f.name} could not be opened. It has to be a ${kind} file saved in the modern format.`); }
  const xml = name => files[name] ? readXml(strFromU8(files[name]).replace(/^<\?xml[^>]*\?>\s*/, ''), { space: true }) : null;
  const relations = part => {
    const dir = part.slice(0, part.lastIndexOf('/') + 1), name = part.slice(dir.length), map = {};
    for (const r of find(xml(`${dir}_rels/${name}.rels`), 'Relationship')) {
      const target = attrOf(r, 'Target'), out = [];
      for (const bit of (target.startsWith('/') ? target.slice(1) : dir + target).split('/')) if (bit === '..') out.pop(); else if (bit !== '.') out.push(bit);
      map[attrOf(r, 'Id')] = { path: attrOf(r, 'TargetMode') === 'External' ? target : out.join('/'), type: attrOf(r, 'Type') };
    }
    return map;
  };
  return { files, xml, relations };
}
const usable = data => data && (data[0] === 0x89 || (data[0] === 0xff && data[1] === 0xd8));

export async function docxBlocks(f) {
  const zip = await unzip(f, 'Word (.docx)'), body = find(zip.xml('word/document.xml'), 'w:body')[0];
  if (!body) throw new Error(`${f.name} is not a Word (.docx) document.`);
  const rels = zip.relations('word/document.xml'), blocks = [], counters = {};
  let left = 0;
  const numbering = zip.xml('word/numbering.xml'), formats = {};
  const abstract = Object.fromEntries(find(numbering, 'w:abstractNum').map(a => [attrOf(a, 'w:abstractNumId'), Object.fromEntries(kids(a, 'w:lvl').map(l => [attrOf(l, 'w:ilvl'), attrOf(kid(l, 'w:numFmt'), 'w:val')]))]));
  for (const n of find(numbering, 'w:num')) formats[attrOf(n, 'w:numId')] = abstract[attrOf(kid(n, 'w:abstractNumId'), 'w:val')] || {};
  const styleNames = Object.fromEntries(find(zip.xml('word/styles.xml'), 'w:style').map(s => [attrOf(s, 'w:styleId'), attrOf(kid(s, 'w:name'), 'w:val') || '']));
  const on = (props, name) => { const node = kid(props, name); return !!node && !['0', 'false', 'none'].includes(attrOf(node, 'w:val')); };

  function paragraph(p, into) {
    const props = kid(p, 'w:pPr'), styleId = attrOf(kid(props, 'w:pStyle'), 'w:val') || '', style = `${styleNames[styleId] || ''} ${styleId}`.toLowerCase();
    let runs = [];
    const pictures = [];
    const read = (nodes, link) => {
      for (const n of nodes) {
        if (n.name === 'w:hyperlink') read(n.children, rels[attrOf(n, 'r:id')]?.path);
        else if (n.name === 'w:r') {
          const rp = kid(n, 'w:rPr'), look = { bold: on(rp, 'w:b'), italic: on(rp, 'w:i'), link };
          for (const c of n.children) {
            if (c.name === 'w:t') runs.push(run(plain(c), look));
            else if (c.name === 'w:tab') runs.push(run('    ', look));
            else if (c.name === 'w:br' || c.name === 'w:cr') { if (attrOf(c, 'w:type') === 'page') { pictures.push({ kind: 'break', at: runs.length }); } else runs.push(run('\n', look)); }
            else if (c.name === 'w:noBreakHyphen') runs.push(run('-', look));
            else if (c.name === 'w:drawing' || c.name === 'w:pict' || c.name === 'mc:AlternateContent') {
              const blip = find([c], 'a:blip')[0] || find([c], 'v:imagedata')[0], data = blip && zip.files[rels[attrOf(blip, 'r:embed') || attrOf(blip, 'r:id')]?.path];
              const extent = find([c], 'wp:extent')[0];
              if (usable(data)) pictures.push({ kind: 'image', data, width: extent ? Number(attrOf(extent, 'cx')) / 12700 : undefined });
              else left++;
            }
          }
        } else if (n.children && !['w:pPr', 'w:del', 'w:instrText'].includes(n.name)) read(n.children, link);
      }
    };
    read(p.children);
    if (into) { into.push(...(into.length ? [run('\n')] : []), ...runs); left += pictures.filter(x => x.kind === 'image').length; return; }
    const level = /heading\s*([1-6])/.exec(style)?.[1] || (/\btitle\b/.test(style) ? 1 : 0);
    const list = kid(props, 'w:numPr'), numId = attrOf(kid(list, 'w:numId'), 'w:val'), depth = Number(attrOf(kid(list, 'w:ilvl'), 'w:val') || 0);
    const align = { center: 'center', right: 'right', end: 'right' }[attrOf(kid(props, 'w:jc'), 'w:val')];
    let marker = null;
    if (numId && numId !== '0') {
      const format = formats[numId]?.[depth];
      if (format && format !== 'bullet' && format !== 'none') {
        const count = counters[numId] ||= [];
        count[depth] = (count[depth] || 0) + 1; count.length = depth + 1;
        const n = count[depth];
        marker = `${format.startsWith('lower') && format.includes('Letter') ? String.fromCharCode(96 + (n - 1) % 26 + 1) : format.startsWith('upper') && format.includes('Letter') ? String.fromCharCode(64 + (n - 1) % 26 + 1) : n}.`;
      } else marker = BULLETS[Math.min(2, depth)];
    } else if (/list bullet|listbullet/.test(style)) marker = BULLETS[0];
    if (pictures.some(x => x.kind === 'break' && x.at === 0)) blocks.push({ kind: 'break' });
    if (runs.some(r => r.text.trim())) blocks.push(level ? { ...heading(+level, runs), align } : para(runs, { align, marker, indent: marker ? depth : 0, after: marker ? .15 : .55, quote: /quote/.test(style) }));
    else if (!pictures.length) blocks.push(para('', { after: 0 }));
    for (const x of pictures) if (x.kind === 'image') blocks.push({ ...x, align });
    if (pictures.some(x => x.kind === 'break' && x.at > 0) || kid(props, 'w:pageBreakBefore')) blocks.push({ kind: 'break' });
  }
  function walk(nodes) {
    for (const n of nodes) {
      if (n.name === 'w:p') paragraph(n);
      else if (n.name === 'w:tbl') blocks.push({ kind: 'table', head: false, rows: kids(n, 'w:tr').map(r => kids(r, 'w:tc').map(c => { const cell = []; for (const p of find(c.children, 'w:p')) paragraph(p, cell); return cell; })) });
      else if (n.name === 'w:sdt') walk(kid(n, 'w:sdtContent')?.children || []);
    }
  }
  walk(body.children);
  const section = find(body.children, 'w:sectPr').at(-1), sheet = kid(section, 'w:pgSz');
  const page = sheet ? [Number(attrOf(sheet, 'w:w')) / 20, Number(attrOf(sheet, 'w:h')) / 20] : null;
  return { blocks, left, page: page?.every(x => x > 100 && x < 5000) ? page : null };
}

/* Slides */
export async function pptxSlides(f) {
  const zip = await unzip(f, 'PowerPoint (.pptx)'), main = zip.xml('ppt/presentation.xml');
  if (!main) throw new Error(`${f.name} is not a PowerPoint (.pptx) file.`);
  const rels = zip.relations('ppt/presentation.xml'), size = find(main, 'p:sldSz')[0];
  const page = size ? [Number(attrOf(size, 'cx')) / 12700, Number(attrOf(size, 'cy')) / 12700] : [960, 540];
  let left = 0;
  const slides = find(main, 'p:sldId').map(s => rels[attrOf(s, 'r:id')]?.path).filter(Boolean).map(part => {
    const tree = find(zip.xml(part), 'p:spTree')[0], own = zip.relations(part), titles = [], body = [], pictures = [];
    const words = p => {
      const runs = [];
      for (const c of p.children) {
        if (c.name === 'a:r' || c.name === 'a:fld') { const rp = kid(c, 'a:rPr'); runs.push(run(plain(kid(c, 'a:t')), { bold: attrOf(rp, 'b') === '1', italic: attrOf(rp, 'i') === '1' })); }
        else if (c.name === 'a:br') runs.push(run('\n'));
      }
      return runs;
    };
    const walk = nodes => {
      for (const n of nodes) {
        if (n.name === 'p:sp') {
          const holder = find([n], 'p:ph')[0], kind = attrOf(holder, 'type') || (holder ? 'body' : 'box');
          if (['sldNum', 'dt', 'ftr'].includes(kind)) continue;
          for (const p of find(kid(n, 'p:txBody')?.children, 'a:p')) {
            const runs = words(p);
            if (!runs.some(r => r.text.trim())) continue;
            if (kind === 'title' || kind === 'ctrTitle') titles.push(runs);
            else {
              const props = kid(p, 'a:pPr'), depth = Number(attrOf(props, 'lvl') || 0), bullet = kind === 'body' && !kid(props, 'a:buNone');
              body.push(para(runs, { marker: bullet ? BULLETS[Math.min(2, depth)] : null, indent: depth, after: .35 }));
            }
          }
        } else if (n.name === 'p:pic') {
          const data = zip.files[own[attrOf(find([n], 'a:blip')[0], 'r:embed')]?.path], ext = find([n], 'a:ext').find(e => attrOf(e, 'cx'));
          if (usable(data)) pictures.push({ kind: 'image', data, width: ext ? Number(attrOf(ext, 'cx')) / 12700 : undefined, align: 'center' });
          else left++;
        } else if (n.name === 'p:graphicFrame') {
          const table = find([n], 'a:tbl')[0];
          if (table) body.push({ kind: 'table', head: true, rows: kids(table, 'a:tr').map(r => kids(r, 'a:tc').map(c => find(c.children, 'a:p').flatMap((p, i) => [...(i ? [run('\n')] : []), ...words(p)]))) });
          else left++;
        } else if (n.name === 'p:grpSp') walk(n.children);
      }
    };
    walk(tree?.children || []);
    return [...titles.map(runs => heading(1, runs, { before: 0 })), ...body, ...pictures];
  });
  if (!slides.length) throw new Error(`${f.name} has no slides.`);
  return { slides, page, left };
}

/* the tools */
const look = (extra = {}) => [sheetField('a4'), check('landscape', 'Sideways pages', false), num('size', 'Text size, points', extra.size || 11), num('margin', 'Margins, mm', 20), sel('family', 'Lettering', FAMILIES, extra.family || 'sans'), check('numbers', 'Number the pages', true), fontFile()];
const settings = v => {
  if (!(v.size >= 5 && v.size <= 60)) throw new Error('The text size has to be between 5 and 60 points.');
  if (!(v.margin >= 0 && v.margin <= 80)) throw new Error('The margins have to be between 0 and 80 mm.');
  return { sheet: v.sheet, landscape: v.landscape, base: v.size, margin: v.margin, family: v.family, numbers: v.numbers, font: v.font };
};
const source = async (v, sample) => {
  if (v.file && await binary(v.file)) throw new Error(`${v.file.name} is not a text file.`);
  const text = v.file ? await v.file.text() : v.text;
  if (!text.trim()) throw new Error(`Type or paste some ${sample}, or choose a file.`);
  return text;
};
const finish = async (blocks, options, name, left = 0, rows = [], note) => {
  const { doc } = await setPages(blocks, options);
  return made(await toBlob(doc), name, [['Pages', doc.getPageCount()], ...rows], { after: [note, left ? `${plural(left, 'picture or object', 'pictures or objects')} could not be carried over.` : ''].filter(Boolean).join(' ') || undefined });
};
const outName = (v, fallback) => `${v.file ? baseName(v.file.name) : fallback}.pdf`;
const SAMPLE_MD = '# Simply Sorted\n\nEverything here is made **in your browser**.\n\n- Headings, lists and *emphasis*\n- Tables, code and [links](https://example.com)\n\n| Item | Count |\n| --- | --- |\n| Pages | 1 |\n';
const SAMPLE_HTML = '<h1>Simply Sorted</h1>\n<p>Everything here is made <b>in your browser</b>.</p>\n<ul>\n  <li>Headings and lists</li>\n  <li>Tables and <a href="https://example.com">links</a></li>\n</ul>';
const office = (id, icon, name, desc, accept, label, run) => pdf(id, icon, name, desc, { accept, fields: [file('file', label, accept), check('numbers', 'Number the pages', false), num('size', 'Text size, points', 11), sel('family', 'Lettering', FAMILIES), fontFile()], manual: true, button: 'Make the PDF', run });

export default [
  pdf('text-to-pdf', 'file-text', 'Text to PDF', 'Turn plain writing into a tidy PDF.', {
    accept: '.txt,text/plain',
    fields: [area('text', 'Your text', 'Simply Sorted\n\nType or paste your words here. Line breaks are kept as you write them.'), file('file', 'Or a text file (optional)', '.txt,.log,.csv,text/plain', { optional: true }), ...look()],
    manual: true, button: 'Make the PDF',
    run: async v => {
      const text = await source(v, 'text');
      const blocks = text.replace(/\r\n?/g, '\n').split('\f').flatMap((part, i) => [...(i ? [{ kind: 'break' }] : []), para(part.replace(/\n$/, ''), { keepSpaces: true, after: 0 })]);
      return finish(blocks, settings(v), outName(v, 'text'));
    },
  }),
  pdf('markdown-to-pdf', 'file-code', 'Markdown to PDF', 'Turn Markdown into a formatted PDF.', {
    accept: '.md,.markdown,text/markdown',
    fields: [area('text', 'Markdown', SAMPLE_MD, { mono: true }), file('file', 'Or a Markdown file (optional)', '.md,.markdown,.txt,text/markdown', { optional: true }), ...look()],
    manual: true, button: 'Make the PDF',
    run: async v => {
      const marked = await lib('marked'), { blocks, left } = markdownBlocks((marked.lexer || marked.marked.lexer)(await source(v, 'Markdown')));
      return finish(blocks, settings(v), outName(v, 'markdown'), left);
    },
  }),
  pdf('html-to-pdf', 'code-xml', 'HTML to PDF', 'Turn the words and structure of an HTML page into a PDF.', {
    accept: '.html,.htm,text/html',
    fields: [area('text', 'HTML', SAMPLE_HTML, { mono: true }), file('file', 'Or an HTML file (optional)', '.html,.htm,text/html', { optional: true }), ...look()],
    manual: true, button: 'Make the PDF', help: 'Headings, paragraphs, lists, tables, links and embedded pictures are carried over. Page styling (CSS) and scripts are not, and nothing is fetched from the web.',
    run: async v => {
      const { blocks, left } = htmlBlocks(await source(v, 'HTML'));
      if (!blocks.length) throw new Error('There are no words or pictures to put on a page.');
      return finish(blocks, settings(v), outName(v, 'page'), left);
    },
  }),
  office('docx-to-pdf', 'file-type', 'Word to PDF', 'Turn the words, tables and pictures of a .docx file into a PDF.', '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Drop a Word (.docx) file', async v => {
    const { blocks, left, page } = await docxBlocks(v.file);
    return finish(blocks, { base: v.size, family: v.family, numbers: v.numbers, font: v.font, page, margin: 22 }, outName(v), left, [], 'This is a re-setting of the content: fonts, columns, headers, footers and exact layout differ from Word.');
  }),
  office('pptx-to-pdf', 'presentation', 'PowerPoint to PDF', 'Turn the words, tables and pictures of each slide into PDF pages.', '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', 'Drop a PowerPoint (.pptx) file', async v => {
    const { slides, page, left } = await pptxSlides(v.file);
    const blocks = slides.flatMap((s, i) => [...(i ? [{ kind: 'break' }] : []), ...(s.length ? s : [para('')])]);
    return finish(blocks, { base: Math.round(v.size * 1.5), family: v.family, numbers: v.numbers, font: v.font, page, margin: 14 }, outName(v), left, [['Slides', slides.length]], 'Themes, shapes, charts and the exact layout of slides are not reproduced.');
  }),
];
