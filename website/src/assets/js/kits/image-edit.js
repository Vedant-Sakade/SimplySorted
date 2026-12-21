// Pictures you work on with the pointer: cropping, hiding and removing parts of them.
import { image, open, flatten, canvasOf, brush, blobOf, straighten } from './imagekit.js';
import { RATIOS } from './image-batch.js';
import * as P from './pixels.js';
import { inpaint, pickMark } from './inpaint.js';
import { el, dropZone, field, save, baseName } from '../ui.js';

const choose = (id, choices, value) => { const s = el('select', { class: 'input', 'data-id': id }, ...choices.map(([v, t]) => el('option', { value: v }, t))); if (value !== undefined) s.value = value; return s; };
const button = (label, onclick, main) => el('button', { class: `button${main ? ' button-solid' : ''}`, type: 'button', onclick }, label);

// A picture on screen that reports drags in its own pixel coordinates.
function board(root, { title, controls, onPicture, onDrag }) {
  const canvas = el('canvas', { class: 'preview board', role: 'img', 'aria-label': 'Your picture. Drag across it to mark an area.' });
  const status = el('p', { class: 'status', role: 'status' }), told = el('p', { class: 'hint' });
  const work = el('div', { class: 'work', hidden: true },
    el('section', { class: 'box' }, canvas, told),
    el('section', { class: 'box' }, el('h2', {}, 'Settings'), ...controls, status));
  const state = { base: null, file: null };
  const say = (text, bad) => { status.textContent = text; bad ? status.dataset.error = '' : delete status.dataset.error; };
  const zone = dropZone(root, { title, multiple: false, onFiles: async ([f]) => {
    say('');
    try {
      const bitmap = await open(f);
      state.base = flatten(bitmap, { max: 30e6 }); state.file = f; bitmap.close?.();
      canvas.width = state.base.width; canvas.height = state.base.height;
      work.hidden = false; onPicture();
    } catch (error) { work.hidden = false; say(error.message, true); }
  } });
  root.append(zone, work);
  const point = e => { const r = canvas.getBoundingClientRect(); return { x: Math.min(canvas.width, Math.max(0, (e.clientX - r.left) * canvas.width / r.width)), y: Math.min(canvas.height, Math.max(0, (e.clientY - r.top) * canvas.height / r.height)) }; };
  let from = null;
  canvas.addEventListener('pointerdown', e => { if (!state.base) return; e.preventDefault(); canvas.setPointerCapture(e.pointerId); from = point(e); onDrag('start', from, from); });
  canvas.addEventListener('pointermove', e => { if (from) onDrag('move', from, point(e)); });
  const end = e => { if (!from) return; onDrag('end', from, point(e)); from = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  // Line widths that look the same on screen whatever the picture size.
  const thin = () => Math.max(1, canvas.width / (canvas.getBoundingClientRect().width || canvas.width));
  return { canvas, state, say, told, thin };
}
const between = (a, b) => ({ x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(a.x - b.x)), h: Math.round(Math.abs(a.y - b.y)) });

function cropper(root) {
  let box = { x: 0, y: 0, w: 1, h: 1 }, moving = null, original = null;
  const tilt = el('input', { type: 'range', min: -45, max: 45, step: .5, value: 0, 'data-id': 'straighten' }), tilted = el('output', {}, '0°');
  const ratio = choose('ratio', [['free', 'Any shape'], ...RATIOS]), format = choose('format', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']]);
  const inputs = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, el('input', { class: 'input', type: 'number', min: k === 'w' || k === 'h' ? 1 : 0, 'data-id': k })]));
  const b = board(root, {
    title: 'Drop a picture to crop',
    controls: [field('Shape', ratio), el('label', { class: 'field' }, el('span', {}, 'Straighten'), el('span', { class: 'range' }, tilt, tilted)), el('div', { class: 'options' }, field('Left', inputs.x), field('Top', inputs.y), field('Width', inputs.w), field('Height', inputs.h)), field('Save as', format),
      el('div', { class: 'row' }, button('Download the crop', async () => {
        try {
          const out = canvasOf(box.w, box.h); brush(out).drawImage(b.state.base, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
          save(await blobOf(out, format.value), `${baseName(b.state.file.name)}-${box.w}x${box.h}.${format.value}`);
        } catch (error) { b.say(error.message, true); }
      }, true), button('Select all', () => { ratio.value = 'free'; set({ x: 0, y: 0, w: b.canvas.width, h: b.canvas.height }); }))],
    onPicture: () => { original = b.state.base; tilt.value = 0; tilted.textContent = '0°'; fit(); },
    onDrag: (phase, from, to) => {
      if (phase === 'start') moving = from.x > box.x && from.x < box.x + box.w && from.y > box.y && from.y < box.y + box.h && (box.w < b.canvas.width || box.h < b.canvas.height) ? { ...box } : null;
      if (moving) return set({ ...moving, x: moving.x + to.x - from.x, y: moving.y + to.y - from.y });
      if (Math.abs(to.x - from.x) < 3 && Math.abs(to.y - from.y) < 3) return;
      const r = between(from, to);
      if (ratio.value !== 'free') {
        const [a, c] = ratio.value.split(':').map(Number), roomX = to.x < from.x ? from.x : b.canvas.width - from.x, roomY = to.y < from.y ? from.y : b.canvas.height - from.y;
        const w = Math.min(Math.max(r.w, r.h * a / c), roomX, roomY * a / c), h = w * c / a;
        return set({ x: to.x < from.x ? from.x - w : from.x, y: to.y < from.y ? from.y - h : from.y, w, h });
      }
      set(r);
    },
  });
  function set(next) {
    const W = b.canvas.width, H = b.canvas.height;
    const w = Math.round(Math.min(W, Math.max(1, next.w))), h = Math.round(Math.min(H, Math.max(1, next.h)));
    box = { w, h, x: Math.round(Math.min(W - w, Math.max(0, next.x))), y: Math.round(Math.min(H - h, Math.max(0, next.y))) };
    for (const k of Object.keys(inputs)) if (document.activeElement !== inputs[k]) inputs[k].value = box[k];
    const g = brush(b.canvas), line = b.thin();
    g.clearRect(0, 0, W, H); g.drawImage(b.state.base, 0, 0);
    g.fillStyle = 'rgba(8,16,12,.55)'; g.beginPath(); g.rect(0, 0, W, H); g.rect(box.x, box.y, box.w, box.h); g.fill('evenodd');
    g.strokeStyle = '#ffffff'; g.lineWidth = line * 1.5; g.strokeRect(box.x, box.y, box.w, box.h);
    g.lineWidth = line * .7; g.beginPath();
    for (const t of [1 / 3, 2 / 3]) { g.moveTo(box.x + box.w * t, box.y); g.lineTo(box.x + box.w * t, box.y + box.h); g.moveTo(box.x, box.y + box.h * t); g.lineTo(box.x + box.w, box.y + box.h * t); }
    g.stroke();
    b.told.textContent = `${box.w} × ${box.h} of ${W} × ${H} px. Drag to draw a box, or drag inside it to move it.`;
  }
  function fit() {
    const W = b.canvas.width, H = b.canvas.height;
    if (ratio.value === 'free') return set({ x: W * .1, y: H * .1, w: W * .8, h: H * .8 });
    const [a, c] = ratio.value.split(':').map(Number), w = Math.min(W, H * a / c), h = w * c / a;
    set({ x: (W - w) / 2, y: (H - h) / 2, w, h });
  }
  ratio.addEventListener('input', () => b.state.base && fit());
  tilt.addEventListener('input', () => { tilted.textContent = `${tilt.value}°`; if (original) { b.state.base = straighten(original, Number(tilt.value)); set(box); } });
  for (const [k, input] of Object.entries(inputs)) input.addEventListener('change', () => { if (input.value !== '') set({ ...box, [k]: Number(input.value) }); input.value = box[k]; });
}

function hider(root, startMode) {
  let boxes = [], draft = null;
  const mode = choose('mode', [['solid', 'Solid block'], ['pixelate', 'Pixelate'], ['blur', 'Blur']], startMode);
  const strength = el('input', { type: 'range', min: 4, max: 80, value: 24, 'data-id': 'strength' });
  const colour = el('input', { type: 'color', value: '#101412', 'data-id': 'colour' });
  const format = choose('format', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']]);
  const undo = button('Undo', () => { boxes.pop(); redraw(); }), clear = button('Clear', () => { boxes = []; redraw(); });
  const download = button('Download', async () => {
    try { save(await blobOf(done, format.value), `${baseName(b.state.file.name)}-${startMode === 'solid' ? 'redacted' : 'pixelated'}.${format.value}`); }
    catch (error) { b.say(error.message, true); }
  }, true);
  let done = null;
  const b = board(root, {
    title: 'Drop a picture',
    controls: [field('Cover with', mode), field('Strength', strength), field('Block colour', colour), field('Save as', format),
      el('div', { class: 'row' }, download, undo, clear, button('Cover everything', () => { boxes.push(make({ x: 0, y: 0, w: b.canvas.width, h: b.canvas.height })); redraw(); })),
      el('p', { class: 'hint' }, 'For passwords, numbers and faces that matter, use the solid block: blurred or pixelated writing can sometimes be worked out.')],
    onPicture: () => { boxes = []; redraw(); },
    onDrag: (phase, from, to) => {
      const r = between(from, to);
      draft = phase === 'end' ? null : r;
      if (phase === 'end' && r.w > 3 && r.h > 3) { boxes.push(make(r)); return redraw(); }
      show();
    },
  });
  const make = r => ({ ...r, mode: mode.value, strength: Number(strength.value), colour: colour.value });
  function redraw() {
    done = canvasOf(b.canvas.width, b.canvas.height);
    const g = brush(done); g.drawImage(b.state.base, 0, 0);
    const unit = Math.max(done.width, done.height) / 1000;
    for (const r of boxes) {
      const x = Math.max(0, r.x), y = Math.max(0, r.y), w = Math.min(done.width - x, r.w), h = Math.min(done.height - y, r.h);
      if (w < 1 || h < 1) continue;
      if (r.mode === 'solid') { g.fillStyle = r.colour; g.fillRect(x, y, w, h); continue; }
      const img = g.getImageData(x, y, w, h);
      if (r.mode === 'pixelate') P.pixelate(img, Math.max(4, r.strength * unit)); else P.blur(img, Math.max(3, r.strength * unit * .7));
      g.putImageData(img, x, y);
    }
    undo.disabled = clear.disabled = !boxes.length;
    b.told.textContent = `${boxes.length} area${boxes.length === 1 ? '' : 's'} covered. Drag across anything you want hidden.`;
    show();
  }
  function show() {
    const g = brush(b.canvas); g.clearRect(0, 0, b.canvas.width, b.canvas.height); g.drawImage(done, 0, 0);
    if (draft) { g.strokeStyle = '#ff3d7f'; g.lineWidth = b.thin() * 2; g.strokeRect(draft.x, draft.y, draft.w, draft.h); }
  }
}

function eraser(root) {
  const size = el('input', { type: 'range', min: 8, max: 150, value: 36, 'data-id': 'brush' });
  const what = choose('what', [['mark', 'Just the lettering or logo'], ['all', 'Everything painted']]);
  const format = choose('format', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']]);
  let marks = null, last = null, painted = false, working = false, history = [];
  const remove = button('Remove what is painted', async () => {
    working = true; refresh(); b.say('Removing…');
    try {
      await new Promise(res => setTimeout(res, 30));
      const { width: W, height: H } = b.state.base, before = b.state.base;
      const after = canvasOf(W, H), g = brush(after); g.drawImage(before, 0, 0);
      const img = g.getImageData(0, 0, W, H), alpha = brush(marks).getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H);
      for (let i = 0; i < mask.length; i++) mask[i] = alpha[i * 4 + 3] > 20 ? 1 : 0;
      const tight = what.value === 'mark' ? pickMark(img, mask) : null;
      await inpaint(img, tight || mask, () => new Promise(res => setTimeout(res)));
      g.putImageData(img, 0, 0);
      if (b.state.base !== before) return;
      history = [...history.slice(-1), before]; b.state.base = after;
      wipe(); b.say(what.value === 'all' ? 'Done. Paint over anything left and remove again.'
        : tight ? 'Done: only the mark was rebuilt. If an outline is left, paint over it and remove again.'
        : 'No single mark colour stood out, so all the paint was rebuilt. If it looks patchy, press Undo and trace the mark with a small brush.');
    } catch (error) { b.say(error.message, true); }
    finally { working = false; refresh(); }
  }, true);
  const undo = button('Undo', () => { b.state.base = history.pop(); b.say(''); refresh(); });
  const clear = button('Clear paint', () => { wipe(); refresh(); });
  const download = button('Download', async () => {
    try { save(await blobOf(b.state.base, format.value), `${baseName(b.state.file.name)}-cleaned.${format.value}`); }
    catch (error) { b.say(error.message, true); }
  });
  const b = board(root, {
    title: 'Drop a picture',
    controls: [field('Brush size', size), field('Take out', what), el('div', { class: 'row' }, remove, undo, clear), field('Save as', format), el('div', { class: 'row' }, download),
      el('p', { class: 'hint' }, 'Solid lettering: paint loosely over it. See-through marks: use a small brush and trace them. A big mark across a face will still show. Please clean only your own pictures, or ones whose owner has said yes.')],
    onPicture: () => { history = []; marks = canvasOf(b.canvas.width, b.canvas.height); painted = false; refresh(); },
    onDrag: (phase, from, to) => {
      if (working) return;
      const g = brush(marks);
      g.strokeStyle = '#ff3d7f'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Number(size.value) * Math.max(b.canvas.width, b.canvas.height) / 1000;
      g.beginPath();
      const start = phase === 'start' ? from : last;
      g.moveTo(start.x, start.y); g.lineTo(to.x, to.y); g.stroke();
      last = to; painted = true; refresh();
    },
  });
  function wipe() { brush(marks).clearRect(0, 0, marks.width, marks.height); painted = false; }
  function refresh() {
    const g = brush(b.canvas); g.clearRect(0, 0, b.canvas.width, b.canvas.height); g.drawImage(b.state.base, 0, 0);
    g.globalAlpha = .55; g.drawImage(marks, 0, 0); g.globalAlpha = 1;
    remove.disabled = working || !painted; clear.disabled = working || !painted; undo.disabled = working || !history.length; download.disabled = working;
    b.told.textContent = 'Paint over the watermark, date stamp or object, a little past its edges.';
  }
}

export default [
  image('image-crop', 'crop', 'Crop image', 'Drag a box over a picture and keep what is inside.', { mount: cropper }),
  image('image-redact', 'square-dashed', 'Redact image', 'Black out names, numbers and faces before sharing.', { mount: root => hider(root, 'solid') }),
  image('image-watermark-remover', 'eraser', 'Watermark remover', 'Paint over a logo, date stamp or object and fill it in from the picture around it.', { mount: eraser, keywords: 'remove object erase inpaint logo date stamp' }),
  image('image-pixelate', 'grid-3x3', 'Pixelate image', 'Pixelate or blur chosen parts of a picture.', { mount: root => hider(root, 'pixelate') }),
];
