// Building new pictures out of others: joining, splitting, framing and writing on them.
import { area, line, sel, check, color, range, num, file, whole, plural } from './f.js';
import { image, pictures, picture, saveAs, each, canvasOf, brush, blobOf, flatten, open, pixels, delivered } from './imagekit.js';
import { cover, contain } from './social.js';
import { rounded, RATIOS } from './image-batch.js';
import { ascii, RAMPS } from './pixels.js';
import { baseName, size } from '../ui.js';

const draw = (w, h, paint) => { const c = canvasOf(w, h); paint(brush(c), c); return c; };
const fonts = async () => { await Promise.all(['700 40px Bricolage', '600 40px Figtree', '400 40px Figtree', '400 40px JetBrains'].map(f => document.fonts.load(f).catch(() => {}))); };
const FACES = { sans: ['Figtree, sans-serif', 'Clean sans'], display: ['Bricolage, sans-serif', 'Bold sans'], serif: ['Georgia, serif', 'Serif'], mono: ['JetBrains, monospace', 'Code'], poster: ['Impact, "Arial Narrow Bold", Bricolage, sans-serif', 'Poster'] };
// Rough brightness of a #rrggbb colour, 0 to 1, to pick readable writing.
const luminance = hex => [1, 3, 5].reduce((sum, at, i) => sum + parseInt(hex.slice(at, at + 2), 16) / 255 * [.2126, .7152, .0722][i], 0);
const shown = (canvas, name, rows) => ({ canvas, name, rows: [['Size', `${canvas.width} × ${canvas.height} px`], ...(rows || [])] });

async function loadAll(v, ctx, order) {
  const files = order === 'name' ? [...v.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : v.files;
  const out = [];
  let total = 0;
  for (const [i, f] of files.entries()) {
    await ctx.step(i, files.length, `Opening ${i + 1} of ${files.length}…`);
    const bitmap = await open(f);
    total += bitmap.width * bitmap.height;
    out.push({ file: f, bitmap });
  }
  if (total > 250e6) throw new Error('Together these are too large for a browser. Use fewer or smaller pictures.');
  return out;
}
const ORDER = sel('order', 'Order', [['added', 'As added'], ['name', 'By file name']]);

export function wrap(g, text, width) {
  const out = [];
  for (const para of text.split('\n')) {
    let row = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = row ? `${row} ${word}` : word;
      if (row && g.measureText(next).width > width) { out.push(row); row = word; } else row = next;
    }
    out.push(row);
  }
  return out;
}

/* joining */
async function join(v, ctx, direction) {
  if (v.files.length < 2) throw new Error('Add at least two pictures.');
  const items = await loadAll(v, ctx, v.order);
  const gap = whole(v.gap, 'the gap', 0, 1000), cut = v.overlap === undefined ? 0 : whole(v.overlap, 'the overlap', 0, 8000);
  const across = direction === 'row', cols = direction === 'grid' ? whole(v.columns, 'the number of columns', 1, 50) : across ? items.length : 1;
  const common = direction === 'row' ? Math.min(...items.map(i => i.bitmap.height)) : Math.min(...items.map(i => i.bitmap.width));
  const boxes = items.map(({ bitmap }, n) => {
    if (direction === 'grid') return { w: Math.max(...items.map(i => i.bitmap.width)), h: Math.max(...items.map(i => i.bitmap.height)), bitmap };
    const k = v.match === false ? 1 : common / (across ? bitmap.height : bitmap.width);
    const skip = n ? Math.min(cut, (across ? bitmap.width : bitmap.height) - 1) : 0;
    return { w: Math.round(bitmap.width * k) - (across ? Math.round(skip * k) : 0), h: Math.round(bitmap.height * k) - (across ? 0 : Math.round(skip * k)), bitmap, skip, k };
  });
  const rows = Math.ceil(items.length / cols);
  const colW = Array.from({ length: cols }, (_, c) => Math.max(...boxes.filter((_, i) => i % cols === c).map(b => b.w), 0));
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...boxes.slice(r * cols, (r + 1) * cols).map(b => b.h)));
  const W = colW.reduce((a, b) => a + b, 0) + gap * (cols - 1), H = rowH.reduce((a, b) => a + b, 0) + gap * (rows - 1);
  const canvas = draw(W, H, g => {
    if (!v.clear) { g.fillStyle = v.fill; g.fillRect(0, 0, W, H); }
    boxes.forEach((b, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const x = colW.slice(0, c).reduce((a, n) => a + n, 0) + gap * c, y = rowH.slice(0, r).reduce((a, n) => a + n, 0) + gap * r;
      const dx = x + Math.round((colW[c] - b.w) / 2), dy = y + Math.round((rowH[r] - b.h) / 2);
      if (direction === 'grid') g.drawImage(b.bitmap, x + Math.round((colW[c] - b.bitmap.width) / 2), y + Math.round((rowH[r] - b.bitmap.height) / 2));
      else g.drawImage(b.bitmap, across ? b.skip : 0, across ? 0 : b.skip, b.bitmap.width - (across ? b.skip : 0), b.bitmap.height - (across ? 0 : b.skip), dx, dy, b.w, b.h);
    });
  });
  items.forEach(i => i.bitmap.close?.());
  return shown(canvas, direction === 'grid' ? 'combined.png' : across ? 'joined-across.png' : 'joined-down.png', [['Pictures', items.length]]);
}
const paper = (clear = false) => [color('fill', 'Background', '#ffffff'), check('clear', 'Transparent background', clear)];
const stitch = (id, icon, name, desc, direction) => image(id, icon, name, desc, {
  fields: [pictures('Drop screenshots, in order'), ORDER, range('overlap', 'Cut from the start of each following one, px', 0, 0, 500, 1, { limit: 8000 }), range('gap', 'Gap, px', 0, 0, 100, 1, { limit: 1000 }), check('match', direction === 'row' ? 'Match their heights' : 'Match their widths', true), ...paper()],
  run: (v, ctx) => join(v, ctx, direction),
});

/* frames around screenshots */
const BACKDROPS = { pine: ['Pine', '#26583f', '#9fd3b3'], dusk: ['Dusk', '#34356b', '#c98bb0'], sand: ['Sand', '#e9d9b6', '#c9774f'], sea: ['Sea', '#123f5c', '#8cc6e0'], paper: ['Paper', '#e8eee3', '#e8eee3'], ink: ['Ink', '#161b18', '#2c3530'], own: ['My colours', null, null], none: ['None (transparent)', null, null] };
const backdropFields = (value = 'pine') => [sel('back', 'Background', Object.entries(BACKDROPS).map(([k, [n]]) => [k, n]), value), color('one', 'My first colour', '#26583f'), color('two', 'My second colour', '#e2bf70'), range('pad', 'Space around, %', 8, 0, 30, 1), range('shadow', 'Shadow', 50, 0, 100, 1), range('angle', 'Background angle', 0, -180, 180, 1), range('turn', 'Rotate, degrees', 0, -45, 45, 1)];

function windowed(shot, kind, v) {
  const round = v.radius ?? 2;
  if (kind === 'none') return draw(shot.width, shot.height, g => { rounded(g, 0, 0, shot.width, shot.height, shot.width * round / 100); g.clip(); g.drawImage(shot, 0, 0); });
  const dark = v.theme === 'dark', bar = Math.round(Math.max(34, shot.width * (kind === 'browser' ? .05 : .036)));
  const ink = dark ? '#d7ded8' : '#3d4641', face = dark ? '#272c29' : '#e9ebe8', field = dark ? '#171a18' : '#ffffff';
  const radius = (kind === 'windows' ? bar * .18 : bar * .32) * round / 2;
  return draw(shot.width, shot.height + bar, g => {
    rounded(g, 0, 0, shot.width, shot.height + bar, radius); g.clip();
    g.fillStyle = face; g.fillRect(0, 0, shot.width, bar);
    g.drawImage(shot, 0, bar);
    g.textBaseline = 'middle'; g.font = `600 ${bar * .36}px Figtree, sans-serif`;
    const mid = bar / 2;
    if (kind !== 'windows') ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(bar * .55 + i * bar * .46, mid, bar * .14, 0, 7); g.fill(); });
    if (kind === 'browser') {
      const x = bar * 2.2, w = shot.width - bar * 3.2;
      g.fillStyle = field; rounded(g, x, bar * .18, w, bar * .64, bar * .32); g.fill();
      g.fillStyle = ink; g.textAlign = 'center'; g.fillText(v.title, x + w / 2, mid, w - bar);
    } else if (kind === 'macos') { g.fillStyle = ink; g.textAlign = 'center'; g.fillText(v.title, shot.width / 2, mid, shot.width - bar * 5); }
    else {
      g.fillStyle = ink; g.textAlign = 'left'; g.fillText(v.title, bar * .45, mid, shot.width - bar * 5);
      g.strokeStyle = ink; g.lineWidth = Math.max(1, bar * .035);
      const s = bar * .13, at = n => shot.width - bar * (.62 + n * 1.05);
      g.beginPath();
      g.moveTo(at(2) - s, mid); g.lineTo(at(2) + s, mid);
      g.rect(at(1) - s, mid - s, s * 2, s * 2);
      g.moveTo(at(0) - s, mid - s); g.lineTo(at(0) + s, mid + s); g.moveTo(at(0) + s, mid - s); g.lineTo(at(0) - s, mid + s);
      g.stroke();
    }
  });
}
function handset(shot, v) {
  const own = v.screen === 'own', w = own ? shot.width : Math.min(shot.width, 1290), h = own ? shot.height : Math.round(w * 19.5 / 9);
  const edge = Math.round(Math.min(w, h) * .035), body = v.body === 'silver' ? '#cfd3d0' : '#151917';
  return draw(w + edge * 2, h + edge * 2, (g, c) => {
    const outer = Math.min(w, h) * .15;
    g.fillStyle = body; rounded(g, 0, 0, c.width, c.height, outer); g.fill();
    g.save(); rounded(g, edge, edge, w, h, outer - edge); g.clip(); g.drawImage(shot, ...cover(shot.width, shot.height, w, h), edge, edge, w, h); g.restore();
    if (v.island) { g.fillStyle = '#050605'; const iw = Math.min(w, h) * .3, ih = iw * .29; if (h >= w) { rounded(g, c.width / 2 - iw / 2, edge + ih * .45, iw, ih, ih / 2); } else { rounded(g, edge + ih * .45, c.height / 2 - iw / 2, ih, iw, ih / 2); } g.fill(); }
  });
}
function notebook(shot, v) {
  const own = v.screen === 'own', w = Math.min(shot.width, 2560), h = own ? Math.round(shot.height * w / shot.width) : Math.round(w * 10 / 16);
  const edge = Math.round(w * .018), lidW = w + edge * 2, lidH = h + edge * 2, total = Math.round(lidW * 1.18), foot = Math.round(lidW * .032);
  const body = v.body === 'silver' ? ['#d9ddda', '#a9afab'] : ['#4a514d', '#262b28'];
  return draw(total, lidH + foot, g => {
    const x = (total - lidW) / 2;
    g.fillStyle = '#111412'; rounded(g, x, 0, lidW, lidH + foot * .2, edge * 1.4); g.fill();
    g.drawImage(shot, ...cover(shot.width, shot.height, w, h), x + edge, edge, w, h);
    const base = g.createLinearGradient(0, lidH, 0, lidH + foot); base.addColorStop(0, body[0]); base.addColorStop(1, body[1]);
    g.fillStyle = base; g.beginPath(); g.roundRect(0, lidH, total, foot, [foot * .1, foot * .1, foot * .7, foot * .7]); g.fill();
    g.fillStyle = body[1]; g.beginPath(); g.roundRect(total / 2 - lidW * .08, lidH, lidW * .16, foot * .32, [0, 0, foot * .3, foot * .3]); g.fill();
  });
}
// Gradient line across W × H. At 0 degrees it runs corner to corner; turning it keeps the corners covered.
export function slant(W, H, degrees = 0) {
  const a = Math.atan2(H, W) + degrees * Math.PI / 180, x = Math.cos(a), y = Math.sin(a), half = (W * Math.abs(x) + H * Math.abs(y)) / 2;
  return [W / 2 - x * half, H / 2 - y * half, W / 2 + x * half, H / 2 + y * half];
}
function staged(object, v) {
  const unit = Math.max(object.width, object.height), pad = Math.round(unit * v.pad / 100);
  const rad = (v.turn || 0) * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const bw = Math.round(object.width * cos + object.height * sin), bh = Math.round(object.width * sin + object.height * cos);
  let W = bw + pad * 2, H = bh + pad * 2;
  if (v.shape && v.shape !== 'fit') { const [a, b] = v.shape.split(':').map(Number); if (W / H < a / b) W = Math.round(H * a / b); else H = Math.round(W * b / a); }
  return draw(W, H, g => {
    if (v.back !== 'none') {
      const [, one, two] = BACKDROPS[v.back], l = g.createLinearGradient(...slant(W, H, v.angle));
      l.addColorStop(0, one ?? v.one); l.addColorStop(1, two ?? v.two); g.fillStyle = l; g.fillRect(0, 0, W, H);
    }
    if (v.shadow && pad) { g.shadowColor = `rgba(6,16,10,${v.shadow / 160})`; g.shadowBlur = Math.min(pad, unit * .06); g.shadowOffsetY = Math.min(pad, unit * .06) * .45; }
    g.translate(Math.round((W - bw) / 2) + bw / 2, Math.round((H - bh) / 2) + bh / 2);
    g.rotate(rad);
    g.drawImage(object, -object.width / 2, -object.height / 2);
  });
}
const mock = (id, icon, name, desc, fields, make) => image(id, icon, name, desc, {
  fields: [picture('Drop a screenshot'), ...fields], stack: false, resultTitle: 'Mockup',
  run: async v => {
    await fonts();
    const bitmap = await open(v.files), shot = flatten(bitmap, { max: 16e6 });
    bitmap.close?.();
    return shown(staged(make(shot, v), v), `${baseName(v.files.name)}-${id.replace(/-(mockup|frame)$/, '')}.png`);
  },
});
const framed = (id, icon, name, desc, kind, title) => mock(id, icon, name, desc, [line('title', kind === 'browser' ? 'Address shown' : 'Window title', title), sel('theme', 'Window', [['light', 'Light'], ['dark', 'Dark']]), range('radius', 'Corner roundness', 2, 0, 15, 1), ...backdropFields()], (shot, v) => windowed(shot, kind, v));
const BODIES = sel('body', 'Body', [['graphite', 'Graphite'], ['silver', 'Silver']]);

/* writing on pictures */
async function written(v, f, work, suffix, format) {
  await fonts();
  const bitmap = await open(f), canvas = work(flatten(bitmap), v);
  bitmap.close?.();
  const blob = await blobOf(canvas, format, 92), name = `${baseName(f.name)}-${suffix}.${format}`;
  return { ...delivered([{ name, blob }]), rows: [['Size', `${canvas.width} × ${canvas.height} px, ${size(blob.size)}`]] };
}
function outlined(g, rows, x, y, step) {
  for (const row of rows) { g.strokeText(row, x, y); g.fillText(row, x, y); y += step; }
}
const SPOTS = [['br', 'Bottom right'], ['bl', 'Bottom left'], ['bc', 'Bottom middle'], ['cc', 'Centre'], ['tl', 'Top left'], ['tc', 'Top middle'], ['tr', 'Top right'], ['cl', 'Middle left'], ['cr', 'Middle right'], ['tile', 'Repeated all over']];
export function spot(code, W, H, w, h, margin) {
  const x = code[1] === 'l' ? margin : code[1] === 'r' ? W - w - margin : (W - w) / 2;
  const y = code[0] === 't' ? margin : code[0] === 'b' ? H - h - margin : (H - h) / 2;
  return [x, y];
}
function mark(canvas, v, logo) {
  const g = brush(canvas), W = canvas.width, H = canvas.height, unit = Math.min(W, H);
  let w, h, paintMark;
  if (logo) { w = W * v.scale / 100 * 3; h = w * logo.height / logo.width; paintMark = (x, y) => g.drawImage(logo, x, y, w, h); }
  else {
    const px = Math.max(8, unit * v.scale / 100);
    g.font = `700 ${px}px Bricolage, sans-serif`; g.textBaseline = 'top';
    w = g.measureText(v.text).width; h = px * 1.15;
    paintMark = (x, y) => { g.fillStyle = v.colour; if (v.shade) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = px * .18; } g.fillText(v.text, x, y); g.shadowColor = 'transparent'; };
  }
  g.globalAlpha = v.opacity / 100;
  const rad = v.angle * Math.PI / 180;
  const place = (x, y) => { g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rad); paintMark(-w / 2, -h / 2); g.restore(); };
  if (v.at === 'tile') { const sx = w + unit * .12, sy = h + unit * .14; for (let y = -sy, row = 0; y < H + sy; y += sy, row++) for (let x = -sx + (row % 2) * sx / 2; x < W + sx; x += sx) place(x, y); }
  else { const turnedW = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), turnedH = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)); const [x, y] = spot(v.at, W, H, turnedW, turnedH, unit * .04); place(x + (turnedW - w) / 2, y + (turnedH - h) / 2); }
  g.globalAlpha = 1;
  return canvas;
}

const PLACEHOLDERS = { custom: ['My own size'], '1200x630': ['Link preview, 1200 × 630'], '1920x1080': ['Full HD, 1920 × 1080'], '1080x1080': ['Square, 1080 × 1080'], '800x600': ['Photo, 800 × 600'], '400x400': ['Avatar, 400 × 400'], '300x250': ['Advert, 300 × 250'], '728x90': ['Banner, 728 × 90'], '390x844': ['Phone screen, 390 × 844'] };

export default [
  image('image-split', 'grid-2x2-check', 'Image splitter', 'Cut a picture into a grid of tiles.', {
    fields: [picture(), num('rows', 'Rows', 3), num('cols', 'Columns', 3), saveAs('png')],
    run: async (v, ctx) => {
      const rows = whole(v.rows, 'the number of rows', 1, 30), cols = whole(v.cols, 'the number of columns', 1, 30);
      if (rows * cols < 2) throw new Error('Ask for at least two tiles.');
      const bitmap = await open(v.files), whole_ = flatten(bitmap); bitmap.close?.();
      if (cols > whole_.width || rows > whole_.height) throw new Error('The picture is too small for that many tiles.');
      const made = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        await ctx.step(r * cols + c, rows * cols, 'Cutting…');
        const x = Math.round(c * whole_.width / cols), y = Math.round(r * whole_.height / rows), w = Math.round((c + 1) * whole_.width / cols) - x, h = Math.round((r + 1) * whole_.height / rows) - y;
        const tile = draw(w, h, g => g.drawImage(whole_, x, y, w, h, 0, 0, w, h));
        made.push({ name: `${baseName(v.files.name)}-r${r + 1}-c${c + 1}.${v.format}`, blob: await blobOf(tile, v.format), note: `${w} × ${h}` });
      }
      return { rows: [['Tiles', made.length]], files: made, zipName: `${baseName(v.files.name)}-tiles.zip` };
    },
  }),
  image('image-combine', 'layout-grid', 'Image combiner', 'Put pictures side by side, stacked or in a grid.', {
    fields: [pictures(), sel('layout', 'Layout', [['row', 'Side by side'], ['column', 'Stacked'], ['grid', 'Grid']]), range('columns', 'Columns in the grid', 2, 1, 10, 1, { limit: 50 }), range('gap', 'Gap, px', 12, 0, 100, 1, { limit: 1000 }), check('match', 'Match their sizes along the join', true), ORDER, ...paper()],
    run: (v, ctx) => join(v, ctx, v.layout),
  }),
  stitch('screenshot-stitch-vertical', 'rows-3', 'Stitch screenshots downward', 'Join screenshots into one long picture.', 'column'),
  stitch('screenshot-stitch-horizontal', 'columns-3', 'Stitch screenshots across', 'Join screenshots into one wide picture.', 'row'),
  image('contact-sheet', 'gallery-thumbnails', 'Contact sheet', 'A single overview page of many pictures, with their names.', {
    manual: true, button: 'Make the sheet',
    fields: [pictures(), range('columns', 'Columns', 4, 1, 12, 1, { limit: 20 }), range('cell', 'Thumbnail width, px', 320, 40, 800, 10, { limit: 1600 }), range('gap', 'Spacing, px', 18, 0, 100, 1, { limit: 200 }), line('title', 'Heading (optional)', ''), check('names', 'Print file names', true), check('crop', 'Crop thumbnails to fill'), ORDER, color('paper', 'Paper colour', '#ffffff')],
    run: async (v, ctx) => {
      await fonts();
      const cols = whole(v.columns, 'the number of columns', 1, 20), cell = whole(v.cell, 'the thumbnail width', 40, 1600), gap = whole(v.gap, 'the spacing', 0, 200);
      const files = v.order === 'name' ? [...v.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : v.files;
      const tall = Math.round(cell * .75), label = v.names ? Math.round(Math.max(18, cell * .09)) : 0, head = v.title.trim() ? Math.round(cell * .28) : 0;
      const rows = Math.ceil(files.length / cols), W = cols * cell + gap * (cols + 1), H = head + rows * (tall + label) + gap * (rows + 1);
      const dark = luminance(v.paper) < .4, canvas = canvasOf(W, H), g = brush(canvas), failed = [];
      g.fillStyle = v.paper; g.fillRect(0, 0, W, H);
      g.fillStyle = dark ? '#e8eee3' : '#1a1f1b'; g.textBaseline = 'middle';
      if (head) { g.font = `700 ${head * .42}px Bricolage, sans-serif`; g.fillText(v.title.trim(), gap, gap / 2 + head / 2, W - gap * 2); }
      for (const [i, f] of files.entries()) {
        await ctx.step(i, files.length, `Placing ${i + 1} of ${files.length}…`);
        const x = gap + (i % cols) * (cell + gap), y = head + gap + Math.floor(i / cols) * (tall + label + gap);
        try {
          const b = await open(f);
          if (v.crop) g.drawImage(b, ...cover(b.width, b.height, cell, tall), x, y, cell, tall);
          else { const [dx, dy, dw, dh] = contain(b.width, b.height, cell, tall); g.drawImage(b, x + dx, y + dy, dw, dh); }
          b.close?.();
        } catch { failed.push(f.name); g.strokeStyle = '#a33'; g.strokeRect(x, y, cell, tall); }
        if (label) { g.fillStyle = dark ? '#b9c4bc' : '#47524b'; g.font = `400 ${label * .68}px Figtree, sans-serif`; g.textAlign = 'center'; g.fillText(f.name, x + cell / 2, y + tall + label / 2 + 1, cell); g.textAlign = 'left'; }
      }
      const blob = await blobOf(canvas, 'jpg', 90);
      return { ...delivered([{ name: 'contact-sheet.jpg', blob }]), rows: [['Pictures', files.length], ['Sheet', `${W} × ${H} px`]], note: failed.length ? `Could not open: ${failed.join(', ')}` : undefined };
    },
  }),
  image('sprite-sheet-generator', 'layout-dashboard', 'Sprite sheet generator', 'Pack icons or frames into one picture, with the CSS to show each.', {
    fields: [pictures(), range('columns', 'Columns (0 picks for you)', 0, 0, 20, 1, { limit: 100 }), range('pad', 'Space between, px', 2, 0, 64, 1, { limit: 200 }), ORDER, line('prefix', 'CSS class prefix', 'sprite')],
    run: async (v, ctx) => {
      const items = await loadAll(v, ctx, v.order), pad = whole(v.pad, 'the space', 0, 200);
      const cols = whole(v.columns, 'the number of columns', 0, 100) || Math.ceil(Math.sqrt(items.length));
      const cw = Math.max(...items.map(i => i.bitmap.width)), ch = Math.max(...items.map(i => i.bitmap.height));
      const prefix = v.prefix.trim().replace(/[^\w-]/g, '-') || 'sprite', taken = new Set();
      const places = items.map(({ file: f, bitmap }, i) => {
        let name = baseName(f.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
        for (let n = 2, stem = name; taken.has(name); n++) name = `${stem}-${n}`;
        taken.add(name);
        return { name, x: (i % cols) * (cw + pad), y: Math.floor(i / cols) * (ch + pad), width: bitmap.width, height: bitmap.height, bitmap };
      });
      const canvas = draw(Math.min(cols, items.length) * (cw + pad) - pad, Math.ceil(items.length / cols) * (ch + pad) - pad, g => places.forEach(p => g.drawImage(p.bitmap, p.x, p.y)));
      const css = `.${prefix} { background-image: url("sprite.png"); background-repeat: no-repeat; display: inline-block; }\n${places.map(p => `.${prefix}-${p.name} { width: ${p.width}px; height: ${p.height}px; background-position: ${p.x ? `-${p.x}px` : '0'} ${p.y ? `-${p.y}px` : '0'}; }`).join('\n')}\n`;
      const map = JSON.stringify(Object.fromEntries(places.map(({ name, x, y, width, height }) => [name, { x, y, width, height }])), null, 2);
      items.forEach(i => i.bitmap.close?.());
      const png = await blobOf(canvas, 'png');
      return { media: { blob: png, name: 'sprite.png', kind: 'image' }, text: css, name: 'sprite.css', files: [{ name: 'sprite.png', blob: png, note: `${canvas.width} × ${canvas.height}` }, { name: 'sprite.css', blob: new Blob([css], { type: 'text/css' }) }, { name: 'sprite.json', blob: new Blob([map], { type: 'application/json' }) }], zipName: 'sprites.zip' };
    },
  }),

  mock('screenshot-studio', 'app-window', 'Screenshot studio', 'Dress up a screenshot with a window, a backdrop and a shadow.', [sel('frame', 'Window', [['macos', 'Mac window'], ['browser', 'Browser'], ['windows', 'Windows window'], ['none', 'No window']]), line('title', 'Title or address', ''), sel('theme', 'Window colour', [['light', 'Light'], ['dark', 'Dark']]), range('radius', 'Corner roundness', 2, 0, 15, 1), sel('shape', 'Final shape', [['fit', 'Fit the picture'], ...RATIOS]), ...backdropFields('dusk')], (shot, v) => windowed(shot, v.frame, v)),
  framed('browser-mockup', 'panel-top', 'Browser mockup', 'Put a screenshot inside a browser window.', 'browser', 'example.com'),
  framed('macos-window-frame', 'app-window-mac', 'Mac window frame', 'Frame a screenshot like a Mac window.', 'macos', 'Untitled'),
  framed('windows-window-frame', 'square-square', 'Windows window frame', 'Frame a screenshot like a Windows window.', 'windows', 'Untitled'),
  mock('phone-mockup', 'smartphone', 'Phone mockup', 'Show a screenshot on a phone.', [sel('screen', 'Screen shape', [['tall', 'Modern phone'], ['own', 'Same as my picture']]), BODIES, check('island', 'Camera cut-out', true), ...backdropFields('sea')], handset),
  mock('laptop-mockup', 'laptop', 'Laptop mockup', 'Show a screenshot on a laptop.', [sel('screen', 'Screen shape', [['wide', 'Laptop, 16:10'], ['own', 'Same as my picture']]), BODIES, ...backdropFields('sand')], notebook),

  image('image-watermark', 'droplet', 'Image watermark', 'Stamp your name or logo on one picture or hundreds.', {
    fields: [pictures(), line('text', 'Watermark text', '© Your name', { wide: true }), file('logo', 'Or a logo picture (optional)', 'image/*', { optional: true }), sel('at', 'Where', SPOTS), range('scale', 'Size, %', 5, 1, 25, 1), range('opacity', 'Opacity, %', 55, 5, 100, 1), range('angle', 'Angle', 0, -90, 90, 1), color('colour', 'Text colour', '#ffffff'), check('shade', 'Soft shadow behind text', true), saveAs('keep', true)],
    run: async (v, ctx) => {
      if (!v.logo && !v.text.trim()) throw new Error('Type a watermark, or add a logo.');
      await fonts();
      const logo = v.logo ? await open(v.logo) : null;
      return each(v, ctx, canvas => mark(canvas, v, logo), { suffix: 'marked', zip: 'watermarked.zip' });
    },
  }),
  image('meme-generator', 'laugh', 'Meme generator', 'Big outlined captions at the top and bottom.', {
    fields: [picture(), line('top', 'Top text', 'WHEN THE FILES', { wide: true }), line('bottom', 'Bottom text', 'ARE FINALLY SORTED', { wide: true }), range('scale', 'Text size, %', 10, 4, 20, 1), color('ink', 'Text colour', '#ffffff'), color('edge', 'Outline colour', '#000000'), check('caps', 'All capitals', true)],
    run: v => written(v, v.files, canvas => {
      const g = brush(canvas), px = Math.max(10, Math.min(canvas.width, canvas.height * 1.4) * v.scale / 100);
      g.font = `700 ${px}px ${FACES.poster[0]}`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = px * .16; g.strokeStyle = v.edge; g.fillStyle = v.ink;
      const prepare = t => wrap(g, v.caps ? t.toUpperCase() : t, canvas.width * .94).filter(Boolean);
      const x = canvas.width / 2, step = px * 1.08;
      g.textBaseline = 'top'; outlined(g, prepare(v.top), x, px * .22, step);
      const low = prepare(v.bottom); g.textBaseline = 'bottom'; outlined(g, low, x, canvas.height - px * .18 - step * (low.length - 1), step);
      return canvas;
    }, 'meme', 'jpg'),
  }),
  image('add-caption', 'captions', 'Add caption', 'A tidy band of text above or below a picture.', {
    fields: [picture(), area('caption', 'Caption', 'A quiet morning at the studio.', { rows: 3, prose: true }), sel('where', 'Place', [['below', 'Below'], ['above', 'Above']]), color('band', 'Band colour', '#ffffff'), color('ink', 'Text colour', '#1a1f1b'), sel('align', 'Align', [['center', 'Centre'], ['left', 'Left']]), sel('face', 'Lettering', Object.entries(FACES).map(([k, [, n]]) => [k, n])), range('scale', 'Text size, %', 4, 2, 12, 1)],
    run: v => written(v, v.files, canvas => {
      if (!v.caption.trim()) throw new Error('Type a caption.');
      const px = Math.max(10, canvas.width * v.scale / 100), pad = px, probe = brush(canvasOf(2, 2));
      probe.font = `600 ${px}px ${FACES[v.face][0]}`;
      const rows = wrap(probe, v.caption.trim(), canvas.width - pad * 2), band = Math.round(rows.length * px * 1.3 + pad * 1.6);
      return draw(canvas.width, canvas.height + band, g => {
        const top = v.where === 'above';
        g.fillStyle = v.band; g.fillRect(0, top ? 0 : canvas.height, canvas.width, band);
        g.drawImage(canvas, 0, top ? band : 0);
        g.font = probe.font; g.textBaseline = 'middle'; g.textAlign = v.align; g.fillStyle = v.ink;
        rows.forEach((r, i) => g.fillText(r, v.align === 'center' ? canvas.width / 2 : pad, (top ? 0 : canvas.height) + pad * .8 + px * 1.3 * (i + .5)));
      });
    }, 'caption', 'jpg'),
  }),
  image('add-text-to-image', 'type', 'Add text to image', 'Place your own words anywhere on a picture.', {
    fields: [picture(), area('text', 'Words', 'Hello there', { rows: 3, prose: true }), range('x', 'Left to right, %', 50, 0, 100, 1), range('y', 'Top to bottom, %', 50, 0, 100, 1), range('scale', 'Size, %', 8, 1, 30, 1), range('angle', 'Angle', 0, -180, 180, 1), sel('face', 'Lettering', Object.entries(FACES).map(([k, [, n]]) => [k, n]), 'display'), color('colour', 'Colour', '#ffffff'), check('box', 'Box behind the words', true), color('boxColour', 'Box colour', '#14352a'), saveAs('jpg')],
    run: v => written(v, v.files, canvas => {
      if (!v.text.trim()) throw new Error('Type some words.');
      const g = brush(canvas), px = Math.max(8, canvas.width * v.scale / 100);
      g.font = `700 ${px}px ${FACES[v.face][0]}`;
      const rows = v.text.split('\n'), w = Math.max(...rows.map(r => g.measureText(r).width)), h = rows.length * px * 1.2;
      g.translate(canvas.width * v.x / 100, canvas.height * v.y / 100); g.rotate(v.angle * Math.PI / 180);
      if (v.box) { g.fillStyle = v.boxColour; rounded(g, -w / 2 - px * .4, -h / 2 - px * .25, w + px * .8, h + px * .5, px * .25); g.fill(); }
      g.fillStyle = v.colour; g.textAlign = 'center'; g.textBaseline = 'middle';
      rows.forEach((r, i) => g.fillText(r, 0, -h / 2 + px * 1.2 * (i + .5)));
      return canvas;
    }, 'text', v.format),
  }),
  image('image-to-ascii', 'square-terminal', 'Image to ASCII art', 'Redraw a picture using only letters and symbols.', {
    fields: [picture(), range('cols', 'Width in characters', 100, 30, 240, 2), sel('ramp', 'Characters', [['classic', 'Classic'], ['detailed', 'Detailed'], ['simple', 'Simple'], ['blocks', 'Blocks']]), check('flip', 'Light letters on dark', true)], stack: true,
    run: async v => {
      await fonts();
      const bitmap = await open(v.files), rows = Math.max(1, Math.round(v.cols * bitmap.height / bitmap.width * .5));
      const small = draw(v.cols, rows, g => g.drawImage(bitmap, 0, 0, v.cols, rows)); bitmap.close?.();
      const text = ascii(pixels(small), RAMPS[v.ramp], v.flip);
      const px = 14, cw = px * .6, canvas = draw(Math.ceil(v.cols * cw) + px * 2, rows * px * 1.2 + px * 2, (g, c) => {
        g.fillStyle = v.flip ? '#101412' : '#ffffff'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = v.flip ? '#dbe5de' : '#14181a'; g.font = `400 ${px}px JetBrains, monospace`; g.textBaseline = 'top';
        text.split('\n').forEach((r, i) => g.fillText(r, px, px + i * px * 1.2));
      });
      return { canvas, name: `${baseName(v.files.name)}-ascii.png`, text, after: 'View the text in a fixed-width font.' };
    },
  }),
  image('placeholder-image', 'image-plus', 'Placeholder image', 'Make a labelled blank picture at any size.', {
    accept: null,
    fields: [sel('preset', 'Preset', Object.entries(PLACEHOLDERS).map(([k, [n]]) => [k, n])), num('w', 'Width', 1200), num('h', 'Height', 800), line('text', 'Text (empty shows the size)', ''), color('back', 'Background', '#d5ded3'), color('ink', 'Text and lines', '#3c5246'), sel('mark', 'Pattern', [['none', 'None'], ['cross', 'Cross'], ['grid', 'Grid']]), sel('format', 'Format', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP'], ['svg', 'SVG']])],
    run: async v => {
      const preset = v.preset === 'custom' ? null : v.preset.split('x').map(Number);
      const W = preset ? preset[0] : whole(v.w, 'the width', 1, 8000), H = preset ? preset[1] : whole(v.h, 'the height', 1, 8000);
      const label = v.text.trim() || `${W} × ${H}`, px = Math.max(8, Math.min(W / Math.max(6, label.length * .62), H * .24));
      const step = Math.max(8, Math.round(Math.min(W, H) / 8)), lines = [];
      if (v.mark === 'cross') lines.push([0, 0, W, H], [W, 0, 0, H]);
      if (v.mark === 'grid') { for (let x = step; x < W; x += step) lines.push([x, 0, x, H]); for (let y = step; y < H; y += step) lines.push([0, y, W, y]); }
      if (v.format === 'svg') {
        const safe = label.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${v.back}"/>${lines.map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${v.ink}" stroke-opacity=".35"/>`).join('')}<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-weight="700" font-size="${Math.round(px)}" fill="${v.ink}">${safe}</text></svg>`;
        return { svg, svgName: `placeholder-${W}x${H}.svg`, rows: [['Size', `${W} × ${H} px`]] };
      }
      await fonts();
      const canvas = draw(W, H, g => {
        g.fillStyle = v.back; g.fillRect(0, 0, W, H);
        g.strokeStyle = v.ink; g.globalAlpha = .35; g.lineWidth = Math.max(1, Math.min(W, H) / 400);
        for (const [a, b, c, d] of lines) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
        g.globalAlpha = 1; g.font = `700 ${px}px Bricolage, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const wide = g.measureText(label).width; g.fillStyle = v.back; g.fillRect(W / 2 - wide / 2 - px * .3, H / 2 - px * .65, wide + px * .6, px * 1.3);
        g.fillStyle = v.ink; g.fillText(label, W / 2, H / 2, W * .96);
      });
      const blob = await blobOf(canvas, v.format);
      return { ...delivered([{ name: `placeholder-${W}x${H}.${v.format}`, blob }]), rows: [['Size', `${W} × ${H} px, ${size(blob.size)}`]] };
    },
  }),
];
