// Reading pictures, making icons and animations.
import { area, line, sel, check, color, range, num, file, whole, plural, toBase64, fromBase64 } from './f.js';
import { image, pictures, picture, open, flatten, canvasOf, brush, blobOf, pixels, paint, delivered, IMG } from './imagekit.js';
import { cover, contain } from './social.js';
import { rounded } from './image-batch.js';
import { dominant, compare, ico } from './pixels.js';
import * as C from './color.js';
import { gcd } from './utils-units.js';
import { identify } from './filemagic.js';
import { el, dropZone, field, save, baseName, uniqueName, size } from '../ui.js';

const draw = (w, h, paintIt) => { const c = canvasOf(w, h); paintIt(brush(c), c); return c; };
const png = async canvas => new Uint8Array(await (await blobOf(canvas, 'png')).arrayBuffer());
const asFile = (name, data, type = 'text/plain', note) => ({ name, blob: new Blob([data], { type }), note });

/* colours */
const sampled = async f => { const b = await open(f), c = flatten(b, { max: 250000 }); b.close?.(); return pixels(c); };
const named = list => list.map(c => ({ hex: C.hex(c), share: c.share }));

function extractor(root) {
  const canvas = el('canvas', { class: 'preview board', role: 'img', 'aria-label': 'Your picture. Click to read a colour.' });
  const chip = el('span', { class: 'chip' }), read = el('dl', { class: 'stats' }), top = el('ul', { class: 'swatches' }), status = el('p', { class: 'status', role: 'status' });
  const work = el('div', { class: 'work', hidden: true },
    el('section', { class: 'box' }, canvas, el('p', { class: 'hint' }, 'Click anywhere on the picture to read that colour.')),
    el('section', { class: 'box' }, el('h2', {}, 'Colour under the pointer'), chip, read, el('h2', {}, 'Main colours'), top, status));
  const copy = async (text, node) => { try { await navigator.clipboard.writeText(text); status.textContent = `Copied ${text}`; } catch { status.textContent = text; } };
  const show = rgb => {
    chip.style.background = C.hex(rgb);
    read.replaceChildren(...C.forms(rgb).slice(0, 4).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, el('button', { class: 'button button-small', type: 'button', onclick: () => copy(v) }, v)))));
  };
  let sample = null;
  const count = el('input', { type: 'range', min: 2, max: 16, value: 8, 'data-id': 'colours' }), counted = el('output', {}, '8');
  const list = () => {
    const colours = dominant(sample, Number(count.value));
    top.replaceChildren(...named(colours).map(({ hex, share }) => { const s = el('span'); s.style.background = hex; return el('li', {}, el('button', { type: 'button', title: `Copy ${hex}`, onclick: () => copy(hex) }, s, el('b', {}, `${hex} ${Math.round(share * 100)}%`))); }));
    return colours;
  };
  count.addEventListener('input', () => { counted.textContent = count.value; if (sample) list(); });
  top.before(el('label', { class: 'field' }, el('span', {}, 'How many colours'), el('span', { class: 'range' }, count, counted)));
  const zone = dropZone(root, { title: 'Drop a picture', multiple: false, onFiles: async ([f]) => {
    try {
      const bitmap = await open(f), c = flatten(bitmap, { max: 4e6 }); bitmap.close?.();
      paint(canvas, pixels(c)); work.hidden = false; status.textContent = '';
      sample = await sampled(f);
      const colours = list();
      if (colours.length) show(colours[0]);
    } catch (error) { work.hidden = false; status.textContent = error.message; status.dataset.error = ''; }
  } });
  canvas.addEventListener('click', e => {
    const r = canvas.getBoundingClientRect(), x = Math.min(canvas.width - 1, Math.floor((e.clientX - r.left) * canvas.width / r.width)), y = Math.min(canvas.height - 1, Math.floor((e.clientY - r.top) * canvas.height / r.height));
    const [red, green, blue] = brush(canvas).getImageData(x, y, 1, 1).data;
    show({ r: red, g: green, b: blue, a: 1 });
  });
  root.append(zone, work);
}

function viewer(root) {
  let items = [], at = 0, zoom = 0, turn = 0;
  const img = el('img', { alt: '' }), stage = el('div', { class: 'viewer', 'data-back': 'checks', tabindex: 0 }), thumbs = el('div', { class: 'thumbs' }), info = el('p', { class: 'hint center', role: 'status' });
  stage.append(img);
  const button = (label, onclick) => el('button', { class: 'button button-small', type: 'button', onclick }, label);
  const back = el('select', { class: 'input', 'aria-label': 'Background', onchange: e => { stage.dataset.back = e.target.value; } }, el('option', { value: 'checks' }, 'Checks'), el('option', { value: 'light' }, 'Light'), el('option', { value: 'dark' }, 'Dark'));
  const box = el('section', { class: 'box', hidden: true },
    el('div', { class: 'row center' }, button('Previous', () => go(at - 1)), button('Next', () => go(at + 1)), button('Fit', () => size_(0)), button('Actual size', () => size_(1)), button('Zoom out', () => size_((zoom || current()) / 1.25)), button('Zoom in', () => size_((zoom || current()) * 1.25)), button('Turn', () => { turn = (turn + 90) % 360; apply(); }), back),
    stage, info, thumbs);
  const current = () => img.naturalWidth ? img.getBoundingClientRect().width / img.naturalWidth : 1;
  const size_ = z => { zoom = z ? Math.min(16, Math.max(.02, z)) : 0; apply(); };
  function apply() {
    const sideways = turn % 180 !== 0;
    img.style.cssText = zoom ? `width: ${img.naturalWidth * zoom}px; max-width: none; transform: rotate(${turn}deg)` : `max-width: ${sideways ? 'min(64vh, 640px)' : '100%'}; max-height: ${sideways ? '100%' : 'min(64vh, 640px)'}; transform: rotate(${turn}deg)`;
    const it = items[at];
    if (it && img.naturalWidth) info.textContent = `${at + 1} of ${items.length}: ${it.file.name}, ${img.naturalWidth} × ${img.naturalHeight} px, ${size(it.file.size)}, ${zoom ? `${Math.round(zoom * 100)}%` : 'fitted'}`;
  }
  function go(n) {
    if (!items.length) return;
    at = (n + items.length) % items.length; turn = 0; zoom = 0;
    img.src = items[at].url; img.alt = items[at].file.name;
    [...thumbs.children].forEach((t, i) => t.setAttribute('aria-current', String(i === at)));
  }
  img.addEventListener('load', apply);
  img.addEventListener('error', () => { info.textContent = `${items[at].file.name} cannot be shown in this browser.`; });
  document.addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1); });
  const zone = dropZone(root, { title: 'Drop pictures to look through', onFiles: files => {
    const first = items.length;
    items.push(...files.map(file => ({ file, url: URL.createObjectURL(file) })));
    thumbs.replaceChildren(...items.map((it, i) => el('button', { type: 'button', title: it.file.name, onclick: () => go(i) }, el('img', { src: it.url, alt: it.file.name }))));
    box.hidden = false; go(first);
  } });
  root.append(zone, box);
}

/* icons */
function squareIcon(source, side, { fit = 'cover', pad = 0, back = null, radius = 0 } = {}) {
  return draw(side, side, g => {
    rounded(g, 0, 0, side, side, side * radius / 100); g.clip();
    if (back) { g.fillStyle = back; g.fillRect(0, 0, side, side); }
    const room = side * (1 - pad / 50), edge = (side - room) / 2;
    if (fit === 'cover') g.drawImage(source, ...cover(source.width, source.height, room, room), edge, edge, room, room);
    else { const [x, y, w, h] = contain(source.width, source.height, room, room); g.drawImage(source, edge + x, edge + y, w, h); }
  });
}
const shrinkTo = async (canvas, side) => { const { render } = await import('../imaging.js'); return canvas.width > side * 2 ? render(canvas, side, side) : draw(side, side, g => g.drawImage(canvas, 0, 0, side, side)); };
async function icoOf(master, sizes) {
  const parts = [];
  for (const s of sizes) parts.push({ size: s, bytes: await png(await shrinkTo(master, s)) });
  return new Blob([ico(parts)], { type: 'image/x-icon' });
}
async function faviconSet(master, name, colour) {
  const out = [{ name: 'favicon.ico', blob: await icoOf(master, [16, 32, 48]), note: '16, 32 and 48 px' }];
  for (const [file_, side] of [['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) out.push({ name: file_, blob: await blobOf(await shrinkTo(master, side), 'png'), note: `${side} × ${side}` });
  const manifest = JSON.stringify({ name, short_name: name, icons: [192, 512].map(s => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })), theme_color: colour, background_color: colour, display: 'standalone' }, null, 2);
  const head = `<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">\n`;
  out.push(asFile('site.webmanifest', manifest, 'application/manifest+json'), asFile('head.html', head, 'text/html', 'Lines for your page'));
  return { media: { blob: out[5].blob, name: 'icon-512.png', kind: 'image' }, files: out, zipName: 'favicons.zip', text: head, name: 'head.html' };
}
const iconLook = (radius = 0) => [sel('fit', 'Fit', [['cover', 'Fill the square'], ['contain', 'Show all of it']]), range('pad', 'Space around, %', 0, 0, 25, 1), range('radius', 'Corner roundness, %', radius, 0, 50, 1), check('fill', 'Fill behind with a colour'), color('back', 'Colour', '#26583f')];
const mastered = async (v, side = 1024) => { const b = await open(v.files), c = flatten(b); b.close?.(); return squareIcon(c, side, { fit: v.fit, pad: v.pad, radius: v.radius, back: v.fill ? v.back : null }); };

const IOS = [[20, 2], [20, 3], [29, 2], [29, 3], [40, 2], [40, 3], [60, 2], [60, 3], [76, 2], [83.5, 2], [1024, 1]];
const ANDROID = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]];

const DOT = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCI+PGNpcmNsZSBjeD0iMzIiIGN5PSIzMiIgcj0iMjgiIGZpbGw9IiMyNjU4M2YiLz48L3N2Zz4=';
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/zip': 'zip', 'text/plain': 'txt', 'application/json': 'json', 'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'audio/wav': 'wav' };

export default [
  image('image-dimensions', 'ruler', 'Image dimensions', 'Width, height, shape and print size of any picture.', {
    fields: [pictures()],
    run: async (v, ctx) => {
      const rows = [];
      for (const [i, f] of v.files.entries()) {
        await ctx.step(i, v.files.length, 'Reading…');
        try {
          const b = await open(f), g = gcd(b.width, b.height) || 1, a = b.width / g, c = b.height / g;
          rows.push([f.name, `${b.width} × ${b.height}`, a <= 50 && c <= 50 ? `${a}:${c}` : `${(b.width / b.height).toFixed(2)}:1`, `${(b.width * b.height / 1e6).toFixed(2)} MP`, `${(b.width / 300 * 2.54).toFixed(1)} × ${(b.height / 300 * 2.54).toFixed(1)} cm`, size(f.size)]);
          b.close?.();
        } catch { rows.push([f.name, 'cannot be opened', '', '', '', size(f.size)]); }
      }
      return { table: { head: ['Picture', 'Pixels', 'Shape', 'Megapixels', 'Print at 300 dpi', 'File size'], rows, name: 'dimensions.csv' } };
    },
  }),
  image('color-extractor', 'pipette', 'Colour extractor', 'Click any spot in a picture to get its exact colour.', { mount: extractor }),
  image('image-palette', 'swatch-book', 'Palette from image', 'Draw a matching colour palette out of a photo.', {
    fields: [picture(), range('count', 'Colours', 6, 2, 12, 1), sel('as', 'Code', [['css', 'CSS variables'], ['hex', 'Plain list'], ['json', 'JSON']])],
    run: async v => {
      const list = named(dominant(await sampled(v.files), v.count));
      if (!list.length) throw new Error('That picture is completely transparent.');
      const text = v.as === 'hex' ? list.map(c => c.hex).join('\n') : v.as === 'json' ? JSON.stringify(list.map(c => ({ hex: c.hex, share: Math.round(c.share * 1000) / 1000 })), null, 2) : `:root {\n${list.map((c, i) => `  --palette-${i + 1}: ${c.hex};`).join('\n')}\n}`;
      return { swatches: list.map(c => [c.hex, `${c.hex} ${Math.round(c.share * 100)}%`]), text, name: { css: 'palette.css', hex: 'palette.txt', json: 'palette.json' }[v.as] };
    },
  }),
  image('image-compare', 'git-compare', 'Image compare', 'Spot every difference between two versions of a picture.', {
    fields: [picture('First picture', 'a'), picture('Second picture', 'b'), sel('view', 'Show', [['diff', 'Differences in red'], ['split', 'Split with a slider'], ['side', 'Side by side']]), range('split', 'Slider position, %', 50, 0, 100, 1), range('tolerance', 'Ignore differences up to', 8, 0, 80, 1)], stack: true,
    run: async v => {
      const [x, y] = await Promise.all([v.a, v.b].map(async f => { const b = await open(f), c = flatten(b, { max: 12e6 }); b.close?.(); return c; }));
      const result = compare(pixels(x), pixels(y), v.tolerance), W = result.image.width, H = result.image.height;
      let canvas;
      if (v.view === 'diff') canvas = paint(canvasOf(W, H), result.image);
      else if (v.view === 'side') canvas = draw(x.width + y.width + 16, H, g => { g.drawImage(x, 0, 0); g.drawImage(y, x.width + 16, 0); });
      else { const cut = Math.round(W * v.split / 100); canvas = draw(W, H, g => { g.drawImage(y, 0, 0); g.save(); g.beginPath(); g.rect(0, 0, cut, H); g.clip(); g.clearRect(0, 0, cut, H); g.drawImage(x, 0, 0); g.restore(); g.fillStyle = '#ff3d7f'; g.fillRect(cut - 1, 0, Math.max(2, W / 500), H); }); }
      const share = result.changed / result.total * 100;
      return { headline: [result.changed ? `${share < .01 ? '< 0.01' : share.toFixed(2)}%` : 'No difference', result.changed ? 'of pixels differ' : 'at this tolerance'], rows: [['First', `${x.width} × ${x.height} px`], ['Second', `${y.width} × ${y.height} px`], ['Pixels that differ', result.changed.toLocaleString('en-US')]], canvas, name: 'comparison.png' };
    },
  }),
  image('image-viewer', 'images', 'Image viewer', 'Look through pictures with zoom and rotate, without opening another app.', { mount: viewer }),
  image('image-to-base64', 'binary', 'Image to Base64', 'Turn a picture into text for code, and text back into a file.', {
    browserOnly: false, accept: '',
    fields: [file('files', 'Drop a file to encode', '', { optional: true }), area('text', 'Or paste Base64 to decode', DOT, { rows: 6 }), sel('as', 'When encoding, write', [['uri', 'Data address'], ['raw', 'Base64 only'], ['css', 'CSS background'], ['html', 'HTML image tag']])],
    run: async v => {
      if (v.files) {
        const f = v.files;
        if (f.size > 8e6) throw new Error('Files over 8 MB make Base64 too long to be useful.');
        const raw = toBase64(new Uint8Array(await f.arrayBuffer())), type = f.type || (await identify(f)).mime || 'application/octet-stream';
        const uri = `data:${type};base64,${raw}`;
        const text = v.as === 'raw' ? raw : v.as === 'css' ? `background-image: url("${uri}");` : v.as === 'html' ? `<img src="${uri}" alt="">` : uri;
        return { rows: [['File', `${f.name}, ${size(f.size)}`], ['As text', `${text.length.toLocaleString('en-US')} characters`]], text, name: `${f.name}.b64.txt` };
      }
      const t = v.text.trim();
      if (!t) throw new Error('Drop a file, or paste Base64.');
      const m = t.match(/data:([^;,]*)(?:;[^;,]*)*;base64,([A-Za-z0-9+/=_\s-]+)/);
      const bytes = fromBase64(m ? m[2] : t);
      const probe = new File([bytes], 'x'), found = await identify(probe);
      const type = m?.[1] || found.mime || 'application/octet-stream', name = `decoded.${EXT[type] || found.expected[0] || 'bin'}`;
      const blob = new Blob([bytes], { type });
      const rows = [['Decoded', `${found.kind}, ${size(bytes.length)}`]];
      return type.startsWith('image/') ? { rows, media: { blob, name, kind: 'image' } } : { rows, files: [{ name, blob }] };
    },
  }),

  image('favicon-generator', 'star', 'Favicon generator', 'All the little icons a website needs, from one picture.', {
    fields: [picture('Drop a square picture or logo'), line('name', 'Site name', 'My site'), ...iconLook()],
    run: async v => faviconSet(await mastered(v), v.name.trim() || 'My site', v.back),
  }),
  image('text-favicon', 'baseline', 'Letter and emoji favicon', 'Make website icons from a letter or an emoji.', {
    accept: null,
    fields: [line('text', 'Letter or emoji', 'S'), line('name', 'Site name', 'My site'), color('back', 'Background', '#26583f'), color('ink', 'Letter colour', '#f6f9f3'), sel('shape', 'Shape', [['rounded', 'Rounded'], ['square', 'Square'], ['circle', 'Circle'], ['none', 'No background']]), range('scale', 'Size, %', 68, 30, 100, 1), sel('weight', 'Weight', [['700', 'Bold'], ['500', 'Medium'], ['400', 'Regular']])],
    run: async v => {
      const text = [...new Intl.Segmenter().segment(v.text.trim())].slice(0, 3).map(s => s.segment).join('');
      if (!text) throw new Error('Type a letter or an emoji.');
      await document.fonts.load(`${v.weight} 100px Bricolage`).catch(() => {});
      const side = 512, master = draw(side, side, g => {
        if (v.shape !== 'none') { g.fillStyle = v.back; if (v.shape === 'circle') { g.beginPath(); g.arc(256, 256, 256, 0, 7); } else rounded(g, 0, 0, side, side, v.shape === 'rounded' ? 112 : 0); g.fill(); }
        let px = side * v.scale / 100;
        const font = () => { g.font = `${v.weight} ${px}px Bricolage, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; };
        font();
        const wide = g.measureText(text).width, room = side * .9;
        if (wide > room) { px *= room / wide; font(); }
        g.fillStyle = v.ink; g.textAlign = 'center';
        const m = g.measureText(text);
        // Centre what is actually drawn, not the font's line box.
        g.fillText(text, 256, 256 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      });
      return faviconSet(master, v.name.trim() || 'My site', v.back);
    },
  }),
  image('image-to-ico', 'file-image', 'Image to ICO', 'Make a Windows icon file with several sizes inside.', {
    fields: [picture(), ...[16, 32, 48, 64, 128, 256].map(s => check(`s${s}`, `${s} px`, [16, 32, 48, 256].includes(s))), ...iconLook()],
    run: async v => {
      const sizes = [16, 32, 48, 64, 128, 256].filter(s => v[`s${s}`]);
      if (!sizes.length) throw new Error('Tick at least one size.');
      const blob = await icoOf(await mastered(v, 512), sizes);
      return { rows: [['Sizes inside', sizes.join(', ')], ['File size', size(blob.size)]], media: { blob, name: `${baseName(v.files.name)}.ico`, kind: 'image' } };
    },
  }),
  image('app-icon-generator', 'grid-2x2', 'App icon generator', 'Icon sets for iPhone, Android and the web from one picture.', {
    fields: [picture('Drop a square picture, ideally 1024 px'), sel('fit', 'Fit', [['cover', 'Fill the square'], ['contain', 'Show all of it']]), range('pad', 'Space around, %', 0, 0, 25, 1), color('back', 'Colour behind clear areas', '#26583f')], manual: true, button: 'Make the icons',
    run: async (v, ctx) => {
      // iOS refuses see-through icons, so every size is drawn on the chosen colour.
      const master = await mastered({ ...v, fill: true, radius: 0 }), { zipBlob } = await import('../zip.js');
      const entries = [], images = [];
      let n = 0;
      for (const [points, scale] of IOS) {
        await ctx.step(n++, IOS.length + ANDROID.length, 'Drawing…');
        const side = Math.round(points * scale), name = `icon-${side}.png`;
        if (!entries.some(e => e.name.endsWith(`/${name}`))) entries.push({ name: `ios/AppIcon.appiconset/${name}`, data: await blobOf(await shrinkTo(master, side), 'png') });
        const idioms = points === 1024 ? ['ios-marketing'] : points === 76 || points === 83.5 ? ['ipad'] : points === 60 ? ['iphone'] : ['iphone', 'ipad'];
        for (const idiom of idioms) images.push({ size: `${points}x${points}`, idiom, scale: `${scale}x`, filename: name });
      }
      entries.push({ name: 'ios/AppIcon.appiconset/Contents.json', data: new Blob([JSON.stringify({ images, info: { version: 1, author: 'xcode' } }, null, 2)]) });
      for (const [density, side] of ANDROID) { await ctx.step(n++, IOS.length + ANDROID.length, 'Drawing…'); entries.push({ name: `android/mipmap-${density}/ic_launcher.png`, data: await blobOf(await shrinkTo(master, side), 'png') }); }
      entries.push({ name: 'android/play-store-512.png', data: await blobOf(await shrinkTo(master, 512), 'png') });
      for (const side of [192, 512]) entries.push({ name: `web/icon-${side}.png`, data: await blobOf(await shrinkTo(master, side), 'png') });
      const zip = await zipBlob(entries);
      return { rows: [['Files', entries.length]], media: { blob: await blobOf(await shrinkTo(master, 512), 'png'), name: 'icon-512.png', kind: 'image' }, files: [{ name: 'app-icons.zip', blob: zip }] };
    },
  }),
  image('gif-maker', 'clapperboard', 'GIF maker', 'Turn a set of pictures into an animation.', {
    manual: true, button: 'Make the GIF',
    fields: [pictures('Drop the frames, in order'), sel('order', 'Order', [['added', 'As added'], ['name', 'By file name']]), range('delay', 'Time per frame, milliseconds', 300, 20, 3000, 10, { limit: 60000 }), range('width', 'Width, px', 600, 16, 2000, 8), sel('fit', 'Frames of another shape', [['contain', 'Show all, add borders'], ['cover', 'Crop to fill']]), color('back', 'Border colour', '#ffffff'), check('loop', 'Repeat forever', true), check('bounce', 'Play forwards, then backwards')],
    run: async (v, ctx) => {
      if (v.files.length < 2) throw new Error('Add at least two pictures.');
      if (v.files.length > 300) throw new Error('That is too many frames for one GIF. Use 300 or fewer.');
      const delay = whole(v.delay, 'the time per frame', 20, 60000), width = whole(v.width, 'the width', 16, 2000);
      const files = v.order === 'name' ? [...v.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : [...v.files];
      const { GIFEncoder, quantize, applyPalette } = await import('../../vendor/gifenc.js');
      const first = await open(files[0]), height = Math.max(1, Math.round(width * first.height / first.width)); first.close?.();
      if (width * height * files.length > 150e6) throw new Error('That animation would be too large. Use a smaller width or fewer frames.');
      const gif = GIFEncoder(), frames = [];
      const canvas = canvasOf(width, height), g = brush(canvas);
      for (const [i, f] of files.entries()) {
        await ctx.step(i, files.length, `Frame ${i + 1} of ${files.length}…`);
        const b = await open(f);
        g.fillStyle = v.back; g.fillRect(0, 0, width, height);
        if (v.fit === 'cover') g.drawImage(b, ...cover(b.width, b.height, width, height), 0, 0, width, height);
        else { const [x, y, w, h] = contain(b.width, b.height, width, height); g.drawImage(b, x, y, w, h); }
        b.close?.();
        const data = g.getImageData(0, 0, width, height).data, palette = quantize(data, 256);
        frames.push({ index: applyPalette(data, palette), palette });
      }
      const play = v.bounce ? [...frames, ...frames.slice(1, -1).reverse()] : frames;
      for (const fr of play) gif.writeFrame(fr.index, width, height, { palette: fr.palette, delay, repeat: v.loop ? 0 : -1 });
      gif.finish();
      const blob = new Blob([gif.bytes()], { type: 'image/gif' });
      return { rows: [['Frames', play.length], ['Size', `${width} × ${height} px`], ['Length', `${(play.length * delay / 1000).toFixed(1)} seconds`], ['File size', size(blob.size)]], media: { blob, name: 'animation.gif', kind: 'image' } };
    },
  }),
];
