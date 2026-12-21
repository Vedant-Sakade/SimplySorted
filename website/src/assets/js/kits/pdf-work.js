// PDF tools you work on by hand: arranging pages, marking them up, signing, redacting and reading.
import { num, sel, whole, plural } from './f.js';
import { pdf, one, pageField, PDF, pdfLib, reader, load, toBlob, made, named, pagesOf, frame, typesetter } from './pdfcore.js';
import { draw } from './pdf-read.js';
import { canvasOf, brush, blobOf } from './imagekit.js';
import { el, dropZone, field, save, size, baseName, keptDownload } from '../ui.js';

const button = (label, onclick, more = {}) => el('button', { class: `button button-small${more.main ? ' button-solid' : ''}`, type: 'button', onclick, 'aria-label': more.name, title: more.name, 'data-act': more.act }, label);
const choose = (id, choices, value) => { const s = el('select', { class: 'input', 'data-id': id }, ...choices.map(([v, t]) => el('option', { value: v }, t))); if (value !== undefined) s.value = value; return s; };
const input = (id, type, value, more = {}) => { const i = el('input', { class: 'input', type, 'data-id': id, ...more }); i.value = value; return i; };
function teller() {
  const line = el('p', { class: 'status', role: 'status' }), again = keptDownload();
  return { node: el('div', { class: 'field' }, line, el('div', { class: 'row' }, again.node)), again, say(text, bad) { again.hide(); line.textContent = text; bad ? line.dataset.error = '' : delete line.dataset.error; }, fail(error) { console.error(error); this.say(error.message || String(error), true); } };
}
// Runs one slow thing at a time, with the button held down meanwhile.
const guarded = (status, work) => async e => {
  const trigger = e?.currentTarget;
  if (trigger) trigger.disabled = true;
  status.say('Working…');
  status.again.start();
  await new Promise(done => setTimeout(done, 20));
  try { status.say(await work() || 'Saved.'); status.again.show(); } catch (error) { status.fail(error); }
  finally { if (trigger) trigger.disabled = false; }
};

/* arranging pages */
export async function assemble(sources, list) {
  const { PDFDocument, degrees } = await pdfLib(), out = await PDFDocument.create(), used = new Set(), first = new Map();
  // The first use of every page is copied in one go, so shared fonts and pictures are stored once.
  for (const source of new Set(list.filter(p => !p.blank).map(p => p.source))) {
    const indices = [...new Set(list.filter(p => !p.blank && p.source === source).map(p => p.index))];
    const copies = await out.copyPages(sources[source], indices);
    indices.forEach((i, n) => first.set(`${source}:${i}`, copies[n]));
  }
  for (const p of list) {
    if (p.blank) { out.addPage(p.blank); continue; }
    const key = `${p.source}:${p.index}`;
    const page = used.has(key) ? (await out.copyPages(sources[p.source], [p.index]))[0] : first.get(key);
    used.add(key);
    out.addPage(page);
    if (p.turn) page.setRotation(degrees((((page.getRotation().angle + p.turn) % 360) + 360) % 360));
  }
  return out;
}

const organiser = mode => async (root, def) => {
  const full = mode !== 'reorder';
  const sources = [], views = [], thumbs = new Map();
  let pages = [], name = 'document', serial = 0, dragged = null;
  const status = teller(), grid = el('ol', { class: 'sheets', 'aria-label': 'Pages' });

  async function add(files) {
    for (const f of files) {
      try {
        const lib = await load(f), view = await reader(f), source = sources.push(lib) - 1;
        views.push(view);
        if (!source) name = baseName(f.name);
        for (let i = 0; i < view.numPages; i++) pages.push({ id: ++serial, source, index: i, turn: 0, chosen: false });
      } catch (error) { status.fail(error); }
    }
    work.hidden = !pages.length;
    show();
  }
  function thumb(p) {
    if (p.blank) return el('div', { class: 'sheet-blank' }, 'Blank');
    const key = `${p.source}:${p.index}`;
    if (!thumbs.has(key)) thumbs.set(key, views[p.source].getPage(p.index + 1).then(async page => {
      const v = page.getViewport({ scale: 1 });
      return (await draw(views[p.source], p.index + 1, 150 / Math.max(v.width, v.height) * 1.5)).toDataURL('image/jpeg', .8);
    }));
    const img = el('img', { alt: '' });
    thumbs.get(key).then(url => { img.src = url; }, error => status.fail(error));
    img.style.transform = `rotate(${p.turn}deg)`;
    return img;
  }
  const move = (from, to) => { if (to < 0 || to >= pages.length || from === to) return; pages.splice(to, 0, ...pages.splice(from, 1)); show(); };
  function show(focus) {
    grid.replaceChildren(...pages.map((p, i) => {
      const label = `page ${i + 1}`;
      const card = el('li', { class: 'sheet-card', draggable: true, 'data-id': p.id },
        el('div', { class: 'sheet-thumb' }, thumb(p)),
        full ? el('label', { class: 'sheet-name' }, el('input', { type: 'checkbox', checked: p.chosen, onchange: e => { p.chosen = e.target.checked; count(); } }), ` ${i + 1}${p.blank ? '' : ` · was ${p.index + 1}${sources.length > 1 ? ` of file ${p.source + 1}` : ''}`}`) : el('span', { class: 'sheet-name' }, `${i + 1} · was ${p.index + 1}`),
        el('div', { class: 'sheet-tools' },
          button('←', () => { move(i, i - 1); show([p.id, 0]); }, { name: `Move ${label} earlier`, act: 'left' }),
          button('→', () => { move(i, i + 1); show([p.id, 1]); }, { name: `Move ${label} later`, act: 'right' }),
          full ? [button('⟳', () => { p.turn = (p.turn + 90) % 360; show(); }, { name: `Turn ${label}`, act: 'turn' }),
            button('⧉', () => { pages.splice(i + 1, 0, { ...p, id: ++serial, chosen: false }); show(); }, { name: `Duplicate ${label}`, act: 'copy' }),
            button('×', () => { pages.splice(i, 1); show(); }, { name: `Remove ${label}`, act: 'remove' })] : null));
      card.addEventListener('dragstart', e => { dragged = i; e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; });
      card.addEventListener('dragover', e => { if (dragged !== null) { e.preventDefault(); e.stopPropagation(); } });
      card.addEventListener('drop', e => { if (dragged === null) return; e.preventDefault(); e.stopPropagation(); move(dragged, i); dragged = null; });
      card.addEventListener('dragend', () => { dragged = null; });
      return card;
    }));
    if (focus) grid.querySelector(`[data-id="${focus[0]}"] .sheet-tools button:nth-child(${focus[1] + 1})`)?.focus();
    count();
  }
  const total = el('p', { class: 'hint' });
  const chosen = () => pages.filter(p => p.chosen);
  function count() { total.textContent = `${plural(pages.length, 'page')}${chosen().length ? `, ${chosen().length} selected` : ''}. Drag pages, or use the arrows.`; }
  const need = list => { if (!list.length) throw new Error(pages.length ? 'Select some pages first.' : 'There are no pages.'); return list; };
  const write = async (list, suffix) => { const blob = await toBlob(await assemble(sources, list)); save(blob, `${name}-${suffix}.pdf`); return `Saved ${plural(list.length, 'page')}, ${size(blob.size)}.`; };
  const adder = el('input', { type: 'file', accept: PDF, multiple: true, hidden: true });
  adder.addEventListener('change', () => { add([...adder.files]); adder.value = ''; });
  const bar = el('div', { class: 'row' },
    full ? [button('Add another PDF', () => adder.click()), adder,
      button('Add a blank page', () => { const last = [...pages].reverse().find(p => !p.blank); const box = last ? sources[last.source].getPage(last.index) : null; const f = box ? frame(box) : { w: 595.28, h: 841.89 }; pages.push({ id: ++serial, blank: [f.w, f.h], turn: 0, chosen: false }); show(); }, { act: 'blank' })] : null,
    button('Reverse order', () => { pages.reverse(); show(); }, { act: 'reverse' }),
    full ? [button('Select all', () => { const all = chosen().length < pages.length; pages.forEach(p => { p.chosen = all; }); show(); }, { act: 'all' }),
      button('Turn selected', () => { chosen().forEach(p => { p.turn = (p.turn + 90) % 360; }); show(); }),
      button('Remove selected', () => { pages = pages.filter(p => !p.chosen); show(); }, { act: 'drop' })] : null);
  const actions = el('div', { class: 'row' },
    button('Save PDF', guarded(status, () => write(need(pages), mode === 'reorder' ? 'reordered' : 'organised')), { main: true, act: 'save' }),
    full && mode !== 'organise' ? [button('Save selected pages', guarded(status, () => write(need(chosen()), 'selected')), { act: 'extract' }),
      button('Save every page separately', guarded(status, async () => {
        const { zipBlob } = await import('../zip.js'), files = [];
        for (const [i, p] of need(pages).entries()) files.push({ name: `${name}-${String(i + 1).padStart(3, '0')}.pdf`, data: await toBlob(await assemble(sources, [p])) });
        save(await zipBlob(files), `${name}-pages.zip`);
      }), { act: 'split' })] : null);
  const work = el('section', { class: 'box', hidden: true }, bar, total, grid, actions, el('p', { class: 'hint' }, 'The new file keeps the pages. Bookmarks and fillable form behaviour are not carried over.'));
  root.append(dropZone(root, { title: full ? 'Drop PDFs' : 'Drop a PDF', multiple: full, accept: def.accept, onFiles: files => { if (!full) { sources.length = views.length = 0; pages = []; thumbs.clear(); } status.say(''); add(files); } }), work, status.node);
};

/* a page on screen with a drawing layer measured in the page's own points */
const SVG = 'http://www.w3.org/2000/svg';
const shape = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); return n; };
function surface() {
  const holder = el('div', { class: 'leaf' }), layer = shape('svg', { class: 'leaf-layer' });
  let turn = 0, dims = { w: 1, h: 1 };
  return {
    holder, layer,
    get dims() { return dims; },
    async show(view, number, zoom = null, rotate = 0) {
      const mine = ++turn, page = await view.getPage(number), base = page.getViewport({ scale: 1, rotation: (page.rotate + rotate) % 360 });
      const fit = Math.min(1.6, Math.max(.2, ((holder.parentElement?.clientWidth || 700) - 34) / base.width)), scale = zoom || fit, dense = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: scale * dense, rotation: (page.rotate + rotate) % 360 });
      const canvas = canvasOf(viewport.width, viewport.height);
      await page.render({ canvasContext: brush(canvas), viewport, background: '#ffffff' }).promise;
      if (mine !== turn) return null;
      dims = { w: base.width, h: base.height };
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Page ${number}`);
      holder.style.width = `${base.width * scale}px`; holder.style.aspectRatio = `${base.width} / ${base.height}`;
      layer.setAttribute('viewBox', `0 0 ${base.width} ${base.height}`);
      holder.replaceChildren(canvas, layer);
      return { page, base, scale };
    },
    point: e => { const r = layer.getBoundingClientRect(); return [Math.max(0, Math.min(dims.w, (e.clientX - r.left) * dims.w / r.width)), Math.max(0, Math.min(dims.h, (e.clientY - r.top) * dims.h / r.height))]; },
  };
}
function pager(onChange) {
  const box = input('page', 'number', 1, { min: 1, 'aria-label': 'Page number' }), of = el('span', { class: 'hint' });
  let current = 1, count = 1;
  const go = n => { current = Math.max(1, Math.min(count, Math.round(n) || 1)); box.value = current; onChange(current); };
  box.addEventListener('change', () => go(+box.value));
  box.classList.add('input-page');
  return { node: el('div', { class: 'row' }, button('Previous', () => go(current - 1), { act: 'previous' }), box, of, button('Next', () => go(current + 1), { act: 'next' })), go, get current() { return current; }, reset(n) { count = n; of.textContent = `of ${n}`; current = 1; box.value = 1; } };
}

const KINDS = {
  text: ['Text', 'Click where the writing should start.'], note: ['Note', 'Click to pin a yellow note.'], highlight: ['Highlight', 'Drag across the words.'], underline: ['Underline', 'Drag across under the words.'], strike: ['Strike out', 'Drag across the words.'],
  box: ['Box', 'Drag to draw a box.'], arrow: ['Arrow', 'Drag from the tail to the tip.'], pen: ['Pen', 'Draw freehand.'], white: ['White out', 'Drag to paint over. The words underneath stay in the file.'], picture: ['Picture', 'Click to place your picture.'], sign: ['Signature', 'Click where the signature should go.'], black: ['Black box', 'Drag over what has to disappear.'],
};
const bounds = m => m.kind === 'pen' ? (() => { const xs = m.points.map(p => p[0]), ys = m.points.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; })() : [Math.min(m.x, m.x + m.w), Math.min(m.y, m.y + m.h), Math.abs(m.w), Math.abs(m.h)];
const head = m => { const a = Math.atan2(m.h, m.w), n = 7 + m.thick * 2, x = m.x + m.w, y = m.y + m.h; return [[x - n * Math.cos(a - .45), y - n * Math.sin(a - .45)], [x, y], [x - n * Math.cos(a + .45), y - n * Math.sin(a + .45)]]; };
function picture(m) {
  const [x, y, w, h] = bounds(m), line = (x1, y1, x2, y2, extra) => shape('line', { x1, y1, x2, y2, stroke: m.colour, 'stroke-width': m.thick, 'stroke-linecap': 'round', ...extra });
  if (m.kind === 'highlight') return shape('rect', { x, y, width: w, height: h, fill: m.colour, opacity: .4 });
  if (m.kind === 'white') return shape('rect', { x, y, width: w, height: h, fill: '#fff', stroke: '#9aa69c', 'stroke-width': .5, 'stroke-dasharray': '3 2' });
  if (m.kind === 'black') return shape('rect', { x, y, width: w, height: h, fill: '#000' });
  if (m.kind === 'box') return shape('rect', { x, y, width: w, height: h, fill: 'none', stroke: m.colour, 'stroke-width': m.thick });
  if (m.kind === 'underline') return line(x, y + h, x + w, y + h);
  if (m.kind === 'strike') return line(x, y + h / 2, x + w, y + h / 2);
  if (m.kind === 'pen') return shape('polyline', { points: m.points.join(' '), fill: 'none', stroke: m.colour, 'stroke-width': m.thick, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  if (m.kind === 'arrow') { const g = shape('g', {}); const tip = head(m); g.append(line(m.x, m.y, m.x + m.w, m.y + m.h), shape('polyline', { points: tip.join(' '), fill: 'none', stroke: m.colour, 'stroke-width': m.thick, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); return g; }
  if (m.kind === 'picture' || m.kind === 'sign') return shape('image', { href: m.url, x, y, width: w, height: h, preserveAspectRatio: 'none' });
  const g = shape('g', {});
  if (m.kind === 'note') g.append(shape('rect', { x, y, width: w, height: h, fill: '#ffef9e', stroke: '#c9a400', 'stroke-width': .6 }));
  m.lines.forEach((text, i) => { const t = shape('text', { x: x + (m.kind === 'note' ? 5 : 0), y: y + (m.kind === 'note' ? 5 : 0) + m.size * (.9 + i * 1.25), 'font-size': m.size, 'font-family': 'Helvetica, Arial, sans-serif', fill: m.kind === 'note' ? '#222' : m.colour, textLength: m.widths[i] || null, lengthAdjust: 'spacingAndGlyphs' }); t.textContent = text; g.append(t); });
  return g;
}
// Letter widths of Helvetica as the saved file will use them, measured on screen.
const measure = (text, px) => { const g = canvasOf(1, 1).getContext('2d'); g.font = `${px}px Helvetica, Arial, sans-serif`; return g.measureText(text).width; };

export async function applyMarks(doc, marks) {
  const L = await pdfLib(), { degrees, rgb, BlendMode, LineCapStyle } = L, type = await typesetter(doc, 'sans'), font = await type.font(), pictures = new Map();
  const ink = hex => { const n = parseInt(hex.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
  for (const m of marks) {
    const page = doc.getPage(m.page - 1), f = frame(page), at = (x, y) => f.at(x, f.h - y);
    const [x, y, w, h] = bounds(m);
    const rect = (extra, rx = x, ry = y, rw = w, rh = h) => { const [ax, ay] = at(rx, ry), [bx, by] = at(rx + rw, ry + rh); page.drawRectangle({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay), ...extra }); };
    const line = (a, b) => { const p = at(...a), q = at(...b); page.drawLine({ start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] }, thickness: m.thick, color: ink(m.colour), lineCap: LineCapStyle.Round }); };
    const write = (lines, left, top, color) => lines.forEach((text, i) => { if (!text) return; const [px, py] = at(left, top + m.size * (.9 + i * 1.25)); page.drawText(type.check(font, text), { x: px, y: py, size: m.size, font, color, rotate: degrees(f.turn) }); });
    if (m.kind === 'highlight') rect({ color: ink(m.colour), opacity: .45, blendMode: BlendMode.Multiply });
    else if (m.kind === 'white') rect({ color: rgb(1, 1, 1) });
    else if (m.kind === 'black') rect({ color: rgb(0, 0, 0) });
    else if (m.kind === 'box') rect({ borderColor: ink(m.colour), borderWidth: m.thick });
    else if (m.kind === 'underline') line([x, y + h], [x + w, y + h]);
    else if (m.kind === 'strike') line([x, y + h / 2], [x + w, y + h / 2]);
    else if (m.kind === 'pen') for (let i = 1; i < m.points.length; i++) line(m.points[i - 1], m.points[i]);
    else if (m.kind === 'arrow') { line([m.x, m.y], [m.x + m.w, m.y + m.h]); const [a, tip, b] = head(m); line(a, tip); line(tip, b); }
    else if (m.kind === 'text') write(m.lines, x, y, ink(m.colour));
    else if (m.kind === 'note') { rect({ color: rgb(1, .94, .62), borderColor: rgb(.79, .64, 0), borderWidth: .6 }); write(m.lines, x + 5, y + 5, rgb(.13, .13, .13)); }
    else {
      if (!pictures.has(m.url)) pictures.set(m.url, await doc.embedPng(m.url));
      const [px, py] = at(x, y + h);
      page.drawImage(pictures.get(m.url), { x: px, y: py, width: w, height: h, rotate: degrees(f.turn) });
    }
  }
}

// A picture file as a PNG data address, with white paper made clear if asked.
async function asStamp(source, clear) {
  const bitmap = await createImageBitmap(source).catch(() => { throw new Error('That file could not be opened as a picture.'); });
  const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)), c = canvasOf(bitmap.width * k, bitmap.height * k), g = brush(c);
  g.drawImage(bitmap, 0, 0, c.width, c.height);
  if (clear) { const data = g.getImageData(0, 0, c.width, c.height), d = data.data; for (let i = 0; i < d.length; i += 4) { const light = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; if (light > 235) d[i + 3] = 0; else if (light > 190) d[i + 3] = d[i + 3] * (235 - light) / 45; } g.putImageData(data, 0, 0); }
  return { url: c.toDataURL('image/png'), ratio: c.height / c.width };
}

function signatureMaker(onReady, status) {
  const pad = el('canvas', { class: 'sign-pad', width: 900, height: 300, role: 'img', 'aria-label': 'Draw your signature here' });
  const colour = choose('ink', [['#16233f', 'Blue-black'], ['#000000', 'Black'], ['#1d3fa0', 'Blue']]);
  const typed = input('typed', 'text', '', { placeholder: 'Your name' });
  const file = el('input', { class: 'input', type: 'file', accept: 'image/png,image/jpeg,image/webp', 'data-id': 'signature-file' });
  const g = pad.getContext('2d', { willReadFrequently: true });
  let from = null, drawn = false;
  const point = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); from = point(e); });
  pad.addEventListener('pointermove', e => { if (!from) return; const to = point(e); g.strokeStyle = colour.value; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(...from); g.lineTo(...to); g.stroke(); from = to; drawn = true; });
  const stop = () => { if (from) { from = null; if (drawn) use(); } };
  pad.addEventListener('pointerup', stop); pad.addEventListener('pointercancel', stop);
  // Cuts the canvas down to the ink.
  function trimmed(canvas) {
    const d = brush(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    let l = canvas.width, t = canvas.height, r = 0, b = 0;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) if (d[(y * canvas.width + x) * 4 + 3] > 20) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    if (r <= l || b <= t) throw new Error('The signature is empty.');
    const out = canvasOf(r - l + 9, b - t + 9); brush(out).drawImage(canvas, l - 4, t - 4, out.width, out.height, 0, 0, out.width, out.height);
    return { url: out.toDataURL('image/png'), ratio: out.height / out.width };
  }
  const use = () => { try { onReady(trimmed(pad)); status.say('Signature ready. Click on the page to place it.'); } catch (error) { status.fail(error); } };
  const clear = () => { g.clearRect(0, 0, pad.width, pad.height); drawn = false; };
  typed.addEventListener('input', () => { clear(); const text = typed.value.trim(); if (!text) return; g.fillStyle = colour.value; let px = 140; do { g.font = `italic ${px}px "Snell Roundhand", "Segoe Script", "Brush Script MT", cursive`; px -= 6; } while (g.measureText(text).width > pad.width - 60 && px > 30); g.textBaseline = 'middle'; g.fillText(text, 30, pad.height / 2); use(); });
  file.addEventListener('change', async () => { if (!file.files[0]) return; try { onReady(await asStamp(file.files[0], true)); status.say('Signature ready. Click on the page to place it.'); } catch (error) { status.fail(error); } });
  return el('div', { class: 'field' }, el('span', {}, 'Your signature: draw it'), pad, el('div', { class: 'row' }, button('Clear', () => { clear(); typed.value = ''; onReady(null); })), el('div', { class: 'options' }, field('Or type it', typed), field('Or use a picture of it', file), field('Ink', colour)));
}

const marker = ({ kinds, title, suffix, colour = '#c0261c', notice }) => async (root, def) => {
  let view = null, bytes = null, name = 'document', marks = [], tool = kinds[0], stamp = null, drawing = null, selected = null;
  const status = teller(), paper = surface(), told = el('p', { class: 'hint' });
  const colourPick = input('colour', 'color', colour), thick = input('thick', 'number', 2, { min: .5, max: 20, step: .5 }), px = input('size', 'number', 14, { min: 5, max: 120 });
  const words = el('textarea', { class: 'input', rows: 2, 'data-id': 'words', placeholder: 'What to write' });
  const wide = input('wide', 'range', 30, { min: 3, max: 100 });
  // The slider also resizes the signature or picture that is selected.
  wide.addEventListener('input', () => { if (!selected?.url) return; const by = paper.dims.w * wide.value / 100 / selected.w; selected.w *= by; selected.h *= by; paint(); });
  const picker = el('input', { class: 'input', type: 'file', accept: 'image/png,image/jpeg,image/webp', 'data-id': 'picture' });
  picker.addEventListener('change', async () => { try { stamp = await asStamp(picker.files[0], false); status.say('Picture ready. Click on the page to place it.'); } catch (error) { status.fail(error); } });
  const finder = input('find', 'text', '', { placeholder: 'Words to black out everywhere' });
  const page = pager(() => { selected = null; render(); });
  const toolButtons = kinds.map(k => button(KINDS[k][0], () => pick(k), { act: k }));
  const options = el('div', { class: 'options' });
  const signer = kinds.includes('sign') ? signatureMaker(s => { stamp = s; }, status) : null;
  function pick(k) {
    tool = k; selected = null; told.textContent = `${KINDS[k][1]} Click a mark to select it.`;
    toolButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.act === k)));
    const fields = [];
    if (k === 'text' || k === 'note') fields.push(field('Writing', words), field('Text size', px));
    if (!['white', 'black', 'note', 'picture', 'sign'].includes(k)) fields.push(field('Colour', colourPick));
    if (['box', 'arrow', 'pen', 'underline', 'strike'].includes(k)) fields.push(field('Line width', thick));
    if (k === 'highlight') colourPick.value = '#ffe23f';
    else if (colourPick.value === '#ffe23f') colourPick.value = colour;
    if (k === 'picture') fields.push(field('Your picture', picker));
    if (k === 'picture' || k === 'sign') fields.push(field('Width, % of the page', wide));
    options.replaceChildren(...fields);
    if (signer) signer.hidden = k !== 'sign';
    paint();
  }
  function paint() {
    const here = marks.filter(m => m.page === page.current);
    paper.layer.replaceChildren(...[...here, ...(drawing ? [drawing] : [])].map(m => { const g = shape('g', { 'data-mark': m.kind }); g.append(picture(m)); return g; }));
    if (selected && here.includes(selected)) { const [x, y, w, h] = bounds(selected); paper.layer.append(shape('rect', { x: x - 3, y: y - 3, width: w + 6, height: h + 6, fill: 'none', stroke: '#1565c0', 'stroke-width': 1, 'stroke-dasharray': '4 3', 'data-selected': '' })); }
    removeButton.disabled = !selected;
    summary.textContent = marks.length ? `${plural(marks.length, 'mark')} on ${plural(new Set(marks.map(m => m.page)).size, 'page')}.` : 'Nothing added yet.';
  }
  async function render() { try { if (await paper.show(view, page.current)) paint(); } catch (error) { status.fail(error); } }
  const hit = ([x, y]) => [...marks].reverse().find(m => { if (m.page !== page.current) return false; const [mx, my, w, h] = bounds(m); return x >= mx - 4 && x <= mx + w + 4 && y >= my - 4 && y <= my + h + 4; });
  const base = extra => ({ kind: tool, page: page.current, colour: colourPick.value, thick: Math.max(.5, +thick.value || 2), ...extra });
  paper.holder.addEventListener('pointerdown', e => {
    if (!view) return;
    e.preventDefault(); paper.holder.setPointerCapture(e.pointerId); status.say('');
    const p = paper.point(e), under = hit(p);
    if (under) { selected = under; if (under.url) wide.value = Math.round(under.w / paper.dims.w * 100); drawing = null; moving = { from: p, mark: under, start: structuredClone(under) }; paint(); return; }
    selected = null;
    try {
      if (tool === 'text' || tool === 'note') {
        const lines = words.value.replace(/\s+$/, '').split('\n');
        if (!words.value.trim()) throw new Error('Type what to write first.');
        const s = Math.max(5, +px.value || 14), widths = lines.map(t => measure(t, s)), pad = tool === 'note' ? 10 : 0;
        marks.push(selected = base({ x: p[0], y: p[1], w: Math.max(...widths) + pad, h: lines.length * s * 1.25 + pad, lines, widths, size: s }));
      } else if (tool === 'picture' || tool === 'sign') {
        if (!stamp) throw new Error(tool === 'sign' ? 'Draw, type or choose your signature first.' : 'Choose a picture first.');
        const w = paper.dims.w * Math.max(3, Math.min(100, +wide.value || 30)) / 100, h = w * stamp.ratio;
        marks.push(selected = base({ x: Math.max(0, Math.min(paper.dims.w - w, p[0] - w / 2)), y: Math.max(0, Math.min(paper.dims.h - h, p[1] - h / 2)), w, h, url: stamp.url }));
      } else drawing = base(tool === 'pen' ? { points: [p] } : { x: p[0], y: p[1], w: 0, h: 0 });
    } catch (error) { status.fail(error); }
    paint();
  });
  let moving = null;
  paper.holder.addEventListener('pointermove', e => {
    if (!view || (!drawing && !moving)) return;
    const p = paper.point(e);
    if (moving) {
      const dx = p[0] - moving.from[0], dy = p[1] - moving.from[1];
      if (moving.start.points) moving.mark.points = moving.start.points.map(([x, y]) => [x + dx, y + dy]); else { moving.mark.x = moving.start.x + dx; moving.mark.y = moving.start.y + dy; }
    } else if (drawing.points) drawing.points.push(p);
    else { drawing.w = p[0] - drawing.x; drawing.h = p[1] - drawing.y; }
    paint();
  });
  const release = () => {
    if (drawing && (drawing.points ? drawing.points.length > 1 : Math.abs(drawing.w) + Math.abs(drawing.h) > 4)) marks.push(drawing);
    drawing = moving = null;
    if (view) paint();
  };
  paper.holder.addEventListener('pointerup', release);
  paper.holder.addEventListener('pointercancel', release);
  const remove = () => { marks = marks.filter(m => m !== selected); selected = null; paint(); };
  const removeButton = button('Remove selected', remove, { act: 'remove' });
  const summary = el('p', { class: 'hint' });
  root.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); remove(); } });

  async function findAll() {
    const wanted = finder.value.trim().toLowerCase();
    if (!wanted) throw new Error('Type the words to look for.');
    let found = 0;
    for (let n = 1; n <= view.numPages; n++) for (const [x, y, w, h] of await matches(view, n, wanted)) { marks.push({ kind: 'black', page: n, x: x - 1.5, y: y - 1.5, w: w + 3, h: h + 3, colour: '#000000', thick: 1 }); found++; }
    paint();
    if (!found) throw new Error('Those words were not found in the text. In a scanned page, draw the boxes by hand.');
    return `Marked ${plural(found, 'place')}. Each box covers the whole run of text that holds the words. Look through every page before saving.`;
  }
  const write = async () => {
    if (!marks.length) throw new Error('Add something to the page first.');
    if (def.id === 'pdf-redact') {
      const blob = await redactedBlob(view, marks, +dpi.value, (n, of) => status.say(`Rebuilding page ${n} of ${of}…`));
      save(blob, `${name}-redacted.pdf`);
      return `Saved ${size(blob.size)}. Every page is now a picture, so the hidden words are gone from the file.`;
    }
    const doc = await load(new File([bytes], `${name}.pdf`));
    await applyMarks(doc, marks);
    const blob = await toBlob(doc);
    save(blob, `${name}-${suffix}.pdf`);
    return `Saved ${size(blob.size)}.`;
  };
  const dpi = choose('dpi', [['150', '150 dpi (good)'], ['200', '200 dpi'], ['300', '300 dpi (large file)']], '150');
  const work = el('div', { class: 'desk', hidden: true },
    el('section', { class: 'box' }, page.node, told, el('div', { class: 'leaf-wrap' }, paper.holder)),
    el('section', { class: 'box' },
      kinds.length > 1 ? el('div', { class: 'row', role: 'group', 'aria-label': 'Tool' }, ...toolButtons) : null,
      signer, options,
      def.id === 'pdf-redact' ? [field('Find and mark', finder), el('div', { class: 'row' }, button('Mark every match', guarded(status, findAll), { act: 'find' })), field('Picture sharpness', dpi)] : null,
      summary,
      el('div', { class: 'row' }, removeButton, button('Undo last', () => { marks.pop(); selected = null; paint(); }, { act: 'undo' }), button('Save PDF', guarded(status, write), { main: true, act: 'save' })),
      status.node,
      el('p', { class: 'hint' }, notice)));
  root.append(dropZone(root, { title, multiple: false, accept: def.accept, onFiles: async ([f]) => {
    status.say('');
    try {
      const next = await reader(f);
      if (def.id !== 'pdf-redact') await load(f);
      view = next; bytes = new Uint8Array(await f.arrayBuffer()); name = baseName(f.name); marks = []; selected = drawing = null;
      work.hidden = false; page.reset(view.numPages); pick(tool); await render();
    } catch (error) { work.hidden = true; root.append(status.node); status.fail(error); }
  } }), work);
};

// Where words appear on a page: the box of every run of text that holds part of a match.
export async function matches(view, number, wanted) {
  const page = await view.getPage(number), base = page.getViewport({ scale: 1 }), items = (await page.getTextContent()).items.filter(i => i.str);
  let text = '';
  const spans = [];
  let last = null;
  for (const item of items) {
    const [a, , , , x, y] = item.transform;
    if (last && (Math.abs(y - last.transform[5]) > 2 || x - (last.transform[4] + last.width) > Math.abs(a) * .2)) text += ' ';
    spans.push([text.length, text.length + item.str.length, item]);
    text += item.str; last = item;
  }
  const hay = text.toLowerCase().replace(/\s/g, ' '), needle = wanted.toLowerCase().replace(/\s+/g, ' '), hit = new Set();
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1)) for (const [from, to, item] of spans) if (from < at + needle.length && to > at) hit.add(item);
  return [...hit].map(item => {
    const [a, b, c, d, x, y] = item.transform, along = Math.hypot(a, b) || 1, up = Math.hypot(c, d) || 1, high = item.height || up;
    const corners = [[0, -.28], [1, -.28], [0, 1.05], [1, 1.05]].map(([s, t]) => base.convertToViewportPoint(x + a / along * item.width * s + c / up * high * t, y + b / along * item.width * s + d / up * high * t));
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  });
}

// Every page is redrawn as a picture with the boxes painted in, so nothing underneath survives.
export async function redactedBlob(view, marks, dpi, progress) {
  const { PDFDocument } = await pdfLib(), out = await PDFDocument.create({ updateMetadata: false });
  for (let n = 1; n <= view.numPages; n++) {
    progress?.(n, view.numPages);
    await new Promise(done => setTimeout(done));
    const page = await view.getPage(n), base = page.getViewport({ scale: 1 });
    const scale = Math.min(dpi / 72, Math.sqrt(40e6 / (base.width * base.height)));
    const canvas = await draw(view, n, scale), g = brush(canvas);
    g.fillStyle = '#000';
    for (const m of marks.filter(x => x.page === n)) { const [x, y, w, h] = bounds(m); g.fillRect(Math.floor(x * scale), Math.floor(y * scale), Math.ceil(w * scale) + 1, Math.ceil(h * scale) + 1); }
    const image = await out.embedJpg(new Uint8Array(await (await blobOf(canvas, 'jpg', 90)).arrayBuffer()));
    out.addPage([base.width, base.height]).drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });
    canvas.width = canvas.height = 0;
  }
  return toBlob(out);
}

/* reading */
async function viewing(root, def) {
  let view = null, zoom = null, rotate = 0, found = [], where = -1;
  const status = teller(), paper = surface();
  const page = pager(() => render());
  const search = input('search', 'search', '', { placeholder: 'Find words', 'aria-label': 'Find words' });
  const level = el('output', { class: 'hint' });
  async function render() {
    try {
      const shown = await paper.show(view, page.current, zoom, rotate);
      if (!shown) return;
      level.textContent = `${Math.round(shown.scale * 100)}%`;
      const wanted = search.value.trim();
      if (wanted && !rotate) paper.layer.append(...(await matches(view, page.current, wanted)).map(([x, y, width, height]) => shape('rect', { x, y, width, height, fill: '#ffd400', opacity: .38, 'data-hit': '' })));
    } catch (error) { status.fail(error); }
  }
  const scaleBy = k => { zoom = Math.max(.2, Math.min(4, (zoom || paper.holder.clientWidth / paper.dims.w) * k)); render(); };
  async function look() {
    const wanted = search.value.trim();
    if (!wanted) { found = []; status.say(''); return render(); }
    status.say('Searching…');
    found = [];
    for (let n = 1; n <= view.numPages; n++) if ((await matches(view, n, wanted)).length) found.push(n);
    where = found.findIndex(n => n >= page.current); if (where < 0) where = 0;
    if (!found.length) { status.say('Not found.'); return render(); }
    status.say(`Found on ${plural(found.length, 'page')}: ${found.slice(0, 20).join(', ')}${found.length > 20 ? '…' : ''}`);
    page.go(found[where]);
  }
  const next = () => { if (!found.length) return look(); where = (where + 1) % found.length; page.go(found[where]); };
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); look(); } });
  search.addEventListener('input', () => { found = []; });
  const wrap = el('div', { class: 'leaf-wrap', tabindex: 0 }, paper.holder);
  wrap.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'PageDown') page.go(page.current + 1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') page.go(page.current - 1); });
  const work = el('section', { class: 'box', hidden: true },
    el('div', { class: 'row' }, page.node, button('−', () => scaleBy(1 / 1.25), { name: 'Zoom out', act: 'out' }), level, button('+', () => scaleBy(1.25), { name: 'Zoom in', act: 'in' }), button('Fit width', () => { zoom = null; render(); }, { act: 'fit' }), button('Turn view', () => { rotate = (rotate + 90) % 360; render(); }, { act: 'turn' })),
    el('div', { class: 'row' }, search, button('Find', look, { act: 'find' }), button('Next match', next, { act: 'match' })),
    status.node, wrap);
  root.append(dropZone(root, { title: 'Drop a PDF to read', multiple: false, accept: def.accept, onFiles: async ([f]) => {
    try { view = await reader(f); zoom = null; rotate = 0; found = []; status.say(''); work.hidden = false; page.reset(view.numPages); await render(); }
    catch (error) { work.hidden = false; status.fail(error); }
  } }), work);
}

/* two simple ones */
export async function reversed(doc) {
  for (let i = doc.getPageCount() - 2; i >= 0; i--) { const p = doc.getPage(i); doc.removePage(i); doc.addPage(p); }
  return doc;
}

export default [
  pdf('pdf-viewer', 'book-open-text', 'PDF viewer', 'Read a PDF with zoom, search and page jumping, without uploading it.', { mount: viewing }),
  pdf('pdf-organizer', 'layout-grid', 'Organise PDF pages', 'Drag, turn, copy and remove pages, or add pages from other files.', { mount: organiser('organise') }),
  pdf('pdf-studio', 'layers', 'PDF page studio', 'Merge, arrange, pull out and split pages on one screen.', { mount: organiser('studio') }),
  pdf('pdf-reorder', 'arrow-up-down', 'Reorder PDF pages', 'Put pages in a new order by dragging them.', { mount: organiser('reorder') }),
  pdf('pdf-reverse', 'arrow-down-up', 'Reverse PDF', 'Flip the page order from last to first.', {
    fields: [one()],
    run: async v => { const doc = await reversed(await load(v.files)); return made(await toBlob(doc), named(v.files, 'reversed'), [['Pages', doc.getPageCount()]]); },
  }),
  pdf('pdf-duplicate', 'copy', 'Duplicate PDF pages', 'Repeat chosen pages as many times as you need.', {
    fields: [one(), pageField('Pages to repeat'), num('times', 'Extra copies of each', 1), sel('place', 'Put the copies', [['after', 'Right after each page'], ['end', 'At the end']])],
    manual: true, button: 'Make copies',
    run: async v => {
      const doc = await load(v.files), source = await load(v.files), chosen = pagesOf(v.pages, doc.getPageCount()), times = whole(v.times, 'the number of copies', 1, 100);
      if (chosen.length * times > 2000) throw new Error('That would add more than 2,000 pages.');
      let shift = 0;
      for (const i of chosen) for (let n = 0; n < times; n++) {
        const [copy] = await doc.copyPages(source, [i]);
        if (v.place === 'end') doc.addPage(copy); else doc.insertPage(i + ++shift, copy);
      }
      return made(await toBlob(doc), named(v.files, 'duplicated'), [['Pages before', source.getPageCount()], ['Pages after', doc.getPageCount()]]);
    },
  }),
  pdf('pdf-editor', 'file-pen', 'PDF editor', 'Add writing, pictures, shapes and white-out on top of pages.', { mount: marker({ kinds: ['text', 'picture', 'box', 'arrow', 'pen', 'highlight', 'white'], title: 'Drop a PDF to edit', suffix: 'edited', colour: '#16233f', notice: 'This adds things on top of the page. It does not rewrite the text already there. To remove something secret, use Redact PDF.' }) }),
  pdf('pdf-annotate', 'highlighter', 'Annotate PDF', 'Highlight, underline, draw and pin notes.', { mount: marker({ kinds: ['highlight', 'underline', 'strike', 'pen', 'arrow', 'box', 'note', 'text'], title: 'Drop a PDF to mark up', suffix: 'annotated', notice: 'Marks become part of the page when saved.' }) }),
  pdf('pdf-sign', 'signature', 'Sign PDF', 'Draw, type or upload your signature and place it on the page.', { keywords: 'document esign e-sign signature contract form fill', mount: marker({ kinds: ['sign', 'text'], title: 'Drop a PDF to sign', suffix: 'signed', colour: '#16233f', notice: 'This places a picture of your signature on the page. It is not a certificate-based digital signature and cannot prove who signed.' }) }),
  pdf('pdf-redact', 'square-slash', 'Redact PDF', 'Black out private details and remove them from the file for good.', { mount: marker({ kinds: ['black'], title: 'Drop a PDF to redact', suffix: 'redacted', notice: 'Saving rebuilds every page as a picture, so text under the boxes cannot be recovered. The text can no longer be selected or searched, and links, forms, attachments and document details are dropped. Check the saved file before sharing it.' }) }),
];
