// Social media: pictures at the sizes platforms use, and tidy writing for posts.
import { tool, textTool, area, line, num, sel, check, color, range, file, whole, lines, plural } from './f.js';
import { el, dropZone, save } from '../ui.js';

const social = (id, icon, name, desc, more) => tool(id, 'social', icon, name, desc, more);
const post = (id, icon, name, desc, sample, run, more) => textTool(id, 'social', icon, name, desc, sample, run, { prose: true, ...more });

export const SIZES = {
  'instagram-post': ['Instagram post', 1080, 1080], 'instagram-portrait': ['Instagram portrait', 1080, 1350], 'instagram-story': ['Instagram story or reel', 1080, 1920],
  'x-post': ['X post picture', 1600, 900], 'x-header': ['X header', 1500, 500], 'linkedin-post': ['LinkedIn post', 1200, 627], 'linkedin-banner': ['LinkedIn banner', 1584, 396],
  'youtube-thumbnail': ['YouTube thumbnail', 1280, 720], 'youtube-banner': ['YouTube banner', 2560, 1440], 'open-graph': ['Link preview (Open Graph)', 1200, 630],
  'facebook-cover': ['Facebook cover', 1640, 624], 'pinterest': ['Pinterest pin', 1000, 1500], 'profile': ['Profile picture', 1080, 1080],
};
// Source rectangle that fills the target without stretching.
export const cover = (sw, sh, dw, dh) => { const s = Math.max(dw / sw, dh / sh); return [(sw - dw / s) / 2, (sh - dh / s) / 2, dw / s, dh / s]; };
export const contain = (sw, sh, dw, dh) => { const s = Math.min(dw / sw, dh / sh); return [(dw - sw * s) / 2, (dh - sh * s) / 2, sw * s, sh * s]; };

// Zooms a cover crop and slides it: across and down run from -100 to 100, 0 is the middle.
export const framed = (W, H, [, , sw, sh], { zoom = 100, across = 0, down = 0 }) => {
  const w = sw / (zoom / 100), h = sh / (zoom / 100);
  return [(W - w) / 2 * (1 - across / 100), (H - h) / 2 * (1 - down / 100), w, h];
};

const FONTS = { display: ['Bricolage', 'Bold sans'], body: ['Figtree', 'Clean sans'], serif: ['Georgia, serif', 'Serif'], mono: ['JetBrains', 'Code'] };
const toBlob = (canvas, type) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('This picture is too large for the browser.')), type, .92));
const wrapText = (g, text, width) => {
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
};

function paint(canvas, s) {
  const { width: w, height: h } = canvas, g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.save();
  if (s.round) { g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); g.clip(); }
  if (s.style === 'solid') g.fillStyle = s.one;
  else if (s.style === 'radial') { const r = g.createRadialGradient(w * .3, h * .25, 0, w * .5, h * .5, Math.hypot(w, h) * .7); r.addColorStop(0, s.one); r.addColorStop(1, s.two); g.fillStyle = r; }
  else { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, s.one); l.addColorStop(1, s.style === 'corners' ? s.one : s.two); g.fillStyle = l; }
  g.fillRect(0, 0, w, h);
  if (s.style === 'corners') for (const [x, y, hex] of [[w, 0, s.two], [0, h, s.three], [w, h, s.four]]) {
    const r = g.createRadialGradient(x, y, 0, x, y, Math.hypot(w, h) * .75); r.addColorStop(0, hex); r.addColorStop(1, `${hex}00`); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }
  if (s.photo) {
    if (s.fit === 'contain') g.drawImage(s.photo, ...contain(s.photo.width, s.photo.height, w, h));
    else {
      let [sx, sy, sw, sh] = cover(s.photo.width, s.photo.height, w, h);
      [sx, sy, sw, sh] = framed(s.photo.width, s.photo.height, [sx, sy, sw, sh], s);
      g.drawImage(s.photo, sx, sy, sw, sh, 0, 0, w, h);
    }
    if (s.shade > 0) { g.fillStyle = `rgba(0,0,0,${s.shade / 100})`; g.fillRect(0, 0, w, h); }
  }
  const unit = Math.min(w, h * 1.6) / 100, pad = unit * 7;
  const family = FONTS[s.font][0];
  const blocks = [];
  for (const [text, size, weight, gap] of [[s.title, unit * s.size, 700, 0], [s.sub, unit * s.size * .46, 500, unit * s.size * .4]]) {
    if (!text.trim()) continue;
    g.font = `${weight} ${size}px ${family}, sans-serif`;
    blocks.push({ rows: wrapText(g, text, w - pad * 2), size, weight, gap: blocks.length ? gap : 0 });
  }
  const total = blocks.reduce((a, b) => a + b.gap + b.rows.length * b.size * 1.16, 0);
  let y = s.place === 'top' ? pad : s.place === 'bottom' ? h - pad - total : (h - total) / 2;
  g.textBaseline = 'top'; g.textAlign = s.align; g.fillStyle = s.ink;
  const x = s.align === 'left' ? pad : s.align === 'right' ? w - pad : w / 2;
  for (const b of blocks) {
    g.font = `${b.weight} ${b.size}px ${family}, sans-serif`; y += b.gap;
    for (const row of b.rows) { g.fillText(row, x, y); y += b.size * 1.16; }
  }
  g.restore();
}

function studio(root, { preset, choose = false, round = false }) {
  const s = { size: preset === 'profile' ? 12 : 8, style: 'linear', one: '#26583f', two: '#0f241a', three: '#e2bf70', four: '#123f5c', ink: '#f6f9f3', title: preset === 'profile' ? '' : 'Your headline here', sub: preset === 'profile' ? '' : 'A short line that says a little more', align: 'center', place: 'middle', font: 'display', photo: null, fit: 'cover', zoom: 100, across: 0, down: 0, shade: preset === 'profile' ? 0 : 30, round: false };
  const canvas = el('canvas', { class: 'preview preview-wide', role: 'img', 'aria-label': 'Preview' });
  const status = el('p', { class: 'status', role: 'status' }), label = el('p', { class: 'hint center' });
  let key = preset, extra = [];
  const draw = () => { for (const node of extra) node.hidden = s.style !== 'corners'; const [name, w, h] = SIZES[key]; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } s.round = round && roundBox.checked; paint(canvas, s); label.textContent = `${name}, ${w} × ${h} pixels`; };
  const bind = (id, labelText, node, wide) => { node.setAttribute('data-id', id); node.value = s[id]; node.addEventListener('input', () => { s[id] = node.type === 'range' ? Number(node.value) : node.value; draw(); }); return el('label', { class: `field${wide ? ' wide' : ''}` }, el('span', {}, labelText), node.type === 'color' ? withCode(id, labelText, node) : node); };
  // A colour can also be typed in as a code, such as a brand colour.
  const withCode = (id, labelText, picker) => {
    const code = el('input', { class: 'input mono', type: 'text', maxlength: 7, spellcheck: 'false', autocomplete: 'off', 'aria-label': `${labelText}, hex code` });
    code.value = picker.value;
    picker.addEventListener('input', () => { code.value = picker.value; });
    code.addEventListener('input', () => { const v = code.value.trim().replace(/^#?/, '#'); if (!/^#[0-9a-f]{6}$/i.test(v)) return; picker.value = v; s[id] = v; draw(); });
    code.addEventListener('change', () => { code.value = picker.value; });
    return el('span', { class: 'colour-pair' }, picker, code);
  };
  const input = (type, extra = {}) => el('input', { class: type === 'color' || type === 'range' ? false : 'input', type, ...extra });
  const pickOne = list => el('select', { class: 'input' }, ...list.map(([v, t]) => el('option', { value: v }, t)));
  const text = rows => el('textarea', { class: 'input short', rows });
  const sizes = el('select', { class: 'input', 'data-id': 'preset' }, ...Object.entries(SIZES).map(([k, [n, w, h]]) => el('option', { value: k }, `${n} (${w} × ${h})`)));
  sizes.value = key; sizes.addEventListener('change', () => { key = sizes.value; draw(); });
  const roundBox = el('input', { type: 'checkbox', 'data-id': 'round' }); roundBox.checked = round; roundBox.addEventListener('change', draw);
  const zone = dropZone(root, { title: 'Add a photo (optional)', multiple: false, accept: 'image/*', onFiles: async files => {
    status.textContent = ''; delete status.dataset.error;
    try { s.photo = await createImageBitmap(files[0]); remove.hidden = false; draw(); }
    catch { status.textContent = 'That file could not be opened as a picture.'; status.dataset.error = ''; }
  } });
  const remove = el('button', { class: 'button button-small', type: 'button', hidden: true, onclick: () => { s.photo = null; remove.hidden = true; zone.reset(); draw(); } }, 'Remove photo');
  const download = (type, ext) => el('button', { class: `button${ext === 'png' ? ' button-solid' : ''}`, type: 'button', 'data-act': ext, onclick: async () => {
    try {
      let from = canvas;
      if (type === 'image/jpeg') { from = el('canvas'); from.width = canvas.width; from.height = canvas.height; const g = from.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, from.width, from.height); g.drawImage(canvas, 0, 0); }
      save(await toBlob(from, type), `${key}.${ext}`);
    } catch (error) { status.textContent = error.message; status.dataset.error = ''; }
  } }, `Download ${ext.toUpperCase()}`);
  extra = [bind('three', 'Colour 3', input('color')), bind('four', 'Colour 4', input('color'))];
  root.append(el('div', { class: 'work' },
    el('section', { class: 'box', 'aria-label': 'Design' }, zone, remove, status,
      el('div', { class: 'options' }, choose ? el('label', { class: 'field wide' }, el('span', {}, 'Size'), sizes) : null,
        bind('title', 'Headline', text(2), true), bind('sub', 'Second line', text(2), true),
        bind('style', 'Background', pickOne([['linear', 'Gradient'], ['radial', 'Soft glow'], ['solid', 'One colour'], ['corners', 'Four colours']])), bind('one', 'Colour 1', input('color')), bind('two', 'Colour 2', input('color')), ...extra, bind('ink', 'Text colour', input('color')),
        bind('font', 'Typeface', pickOne(Object.entries(FONTS).map(([k, [, n]]) => [k, n]))), bind('size', 'Text size', input('range', { min: 3, max: 20, step: .5 })),
        bind('align', 'Align', pickOne([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])), bind('place', 'Position', pickOne([['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']])),
        bind('fit', 'Photo', pickOne([['cover', 'Fill the frame'], ['contain', 'Show all of it']])), bind('zoom', 'Photo zoom', input('range', { min: 100, max: 300, step: 5 })), bind('across', 'Photo left or right', input('range', { min: -100, max: 100, step: 1 })), bind('down', 'Photo up or down', input('range', { min: -100, max: 100, step: 1 })), bind('shade', 'Darken photo', input('range', { min: 0, max: 85, step: 5 })),
        round ? el('label', { class: 'check' }, roundBox, el('span', {}, 'Round, with clear corners')) : null)),
    el('section', { class: 'box', 'aria-label': 'Result' }, canvas, label, el('div', { class: 'row center' }, download('image/png', 'png'), download('image/jpeg', 'jpg')))));
  draw();
  document.fonts.load('700 40px Bricolage').then(draw).catch(() => {});
  document.fonts.load('500 40px Figtree').then(draw).catch(() => {});
  document.fonts.load('500 40px JetBrains').then(draw).catch(() => {});
}

async function resize(v) {
  const keys = v.preset === 'all' ? Object.keys(SIZES).filter(k => k !== 'profile') : [v.preset], out = [];
  for (const source of v.files) {
    let bitmap;
    try { bitmap = await createImageBitmap(source); } catch { throw new Error(`${source.name} could not be opened as a picture.`); }
    for (const key of keys) {
      const [, w, h] = SIZES[key], canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.fillStyle = v.fill; g.fillRect(0, 0, w, h);
      if (v.fit === 'crop') g.drawImage(bitmap, ...framed(bitmap.width, bitmap.height, cover(bitmap.width, bitmap.height, w, h), v), 0, 0, w, h);
      else {
        if (v.fit === 'blur') { g.filter = `blur(${Math.round(Math.min(w, h) / 25)}px)`; g.drawImage(bitmap, ...cover(bitmap.width, bitmap.height, w, h), -40, -40, w + 80, h + 80); g.filter = 'none'; }
        g.drawImage(bitmap, ...contain(bitmap.width, bitmap.height, w, h));
      }
      const type = v.format === 'png' ? 'image/png' : 'image/jpeg';
      out.push({ name: `${source.name.replace(/\.[^.]*$/, '')}-${key}.${v.format}`, blob: await toBlob(canvas, type), note: `${w} × ${h}` });
    }
    bitmap.close();
  }
  return { files: out, zipName: 'social-sizes.zip' };
}

const sizeTool = (id, icon, name, desc, preset) => social(id, icon, name, desc, { mount: root => studio(root, { preset }), accept: 'image/*' });

/* counting, the way each platform counts */
const graphemes = s => [...new Intl.Segmenter().segment(s)].map(x => x.segment);
export const xLength = text => {
  let n = 0;
  const rest = text.replace(/https?:\/\/[^\s]+/g, () => { n += 23; return ''; });
  for (const g of graphemes(rest)) {
    const c = g.codePointAt(0);
    const light = c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);
    n += light && !/\p{Extended_Pictographic}/u.test(g) ? 1 : 2;
  }
  return n;
};
const LIMITS = [['X post', 280, xLength], ['Threads', 500], ['Bluesky', 300], ['Mastodon', 500], ['Instagram caption', 2200], ['LinkedIn post', 3000], ['TikTok caption', 4000], ['YouTube title', 100], ['YouTube description', 5000], ['Pinterest description', 500], ['Text message (one part)', 160]];

export const splitThread = (text, limit, { numbers = true, measure = xLength } = {}) => {
  const room = limit - (numbers ? 8 : 0);
  if (room < 20) throw new Error('The limit is too small to split into.');
  const out = [];
  let current = '';
  const push = () => { if (current.trim()) out.push(current.trim()); current = ''; };
  const add = (piece, joiner) => {
    const next = current ? current + joiner + piece : piece;
    if (measure(next) <= room) { current = next; return true; }
    return false;
  };
  for (const [p, para] of text.replace(/\r/g, '').split(/\n\s*\n/).entries()) {
    const sentences = para.trim().match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)\s*/g) || [];
    sentences.forEach((s, i) => {
      const sentence = s.trim();
      if (!sentence) return;
      const joiner = i === 0 && p ? '\n\n' : ' ';
      if (add(sentence, joiner)) return;
      push();
      if (add(sentence, joiner)) return;
      for (let word of sentence.split(/\s+/)) {
        if (add(word, ' ')) continue;
        push();
        while (measure(word) > room) { const g = graphemes(word); let n = Math.min(g.length - 1, room); while (measure(g.slice(0, n).join('')) > room) n--; out.push(g.slice(0, n).join('')); word = g.slice(n).join(''); }
        current = word;
      }
    });
  }
  push();
  return numbers && out.length > 1 ? out.map((t, i) => `${t} ${i + 1}/${out.length}`) : out;
};

export const hashtags = (text, { style = 'pascal', limit = 30 } = {}) => {
  const seen = new Set(), out = [];
  for (const phrase of text.split(/[\n,;#]+/)) {
    const words = phrase.normalize('NFC').match(/[\p{L}\p{M}\p{N}_]+/gu);
    if (!words) continue;
    const joined = style === 'lower' ? words.join('').toLowerCase() : words.map((w, i) => style === 'camel' && !i ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)).join('');
    if (/^\p{N}+$/u.test(joined) || seen.has(joined.toLowerCase())) continue;
    seen.add(joined.toLowerCase()); out.push(`#${joined}`);
  }
  return { tags: out.slice(0, limit), dropped: Math.max(0, out.length - limit) };
};

// Some apps swallow empty lines; a Braille blank keeps them.
const BLANK = '⠀';
export const keepBreaks = text => lines(text.replace(/[ \t]+$/gm, '')).map(l => l === '' ? BLANK : l).join('\n');

export default [
  social('social-image-maker', 'image-plus', 'Social image maker', 'Headline, colours and photo, sized for any platform.', { mount: root => studio(root, { preset: 'instagram-post', choose: true }), accept: 'image/*' }),
  social('social-image-resizer', 'crop', 'Social image resizer', 'Fit a picture to every platform size at once.', {
    fields: [file('files', 'Drop pictures', 'image/*', { multiple: true }), sel('preset', 'Size', [['all', 'Every size'], ...Object.entries(SIZES).map(([k, [n, w, h]]) => [k, `${n} (${w} × ${h})`])], 'instagram-post'), sel('fit', 'Fit', [['crop', 'Crop to fill'], ['blur', 'All of it, on a blurred copy'], ['pad', 'All of it, on a colour']]), color('fill', 'Colour behind', '#e8eee3'), range('zoom', 'Zoom when cropping, %', 100, 100, 300, 5), range('across', 'Crop left or right', 0, -100, 100, 1), range('down', 'Crop up or down', 0, -100, 100, 1), sel('format', 'Save as', [['jpg', 'JPG'], ['png', 'PNG']])],
    button: 'Make the pictures', manual: true, browserOnly: true, accept: 'image/*', run: resize,
  }),
  sizeTool('instagram-post-image', 'square', 'Instagram post picture', 'A square post at 1080 × 1080.', 'instagram-post'),
  sizeTool('instagram-story-image', 'smartphone', 'Instagram story picture', 'A tall story at 1080 × 1920.', 'instagram-story'),
  sizeTool('x-post-image', 'image', 'X post picture', 'A wide post picture at 1600 × 900.', 'x-post'),
  sizeTool('x-header-image', 'panel-top', 'X header picture', 'A profile header at 1500 × 500.', 'x-header'),
  sizeTool('linkedin-post-image', 'briefcase', 'LinkedIn post picture', 'A feed picture at 1200 × 627.', 'linkedin-post'),
  sizeTool('linkedin-banner-image', 'panel-top-open', 'LinkedIn banner', 'A profile banner at 1584 × 396.', 'linkedin-banner'),
  sizeTool('youtube-thumbnail-image', 'square-play', 'YouTube thumbnail', 'A bold thumbnail at 1280 × 720.', 'youtube-thumbnail'),
  sizeTool('youtube-banner-image', 'tv', 'YouTube channel banner', 'Channel art at 2560 × 1440.', 'youtube-banner'),
  sizeTool('og-image-maker', 'link-2', 'Link preview picture', 'The 1200 × 630 card shown when a link is shared.', 'open-graph'),
  social('profile-picture-maker', 'circle-user-round', 'Profile picture maker', 'Crop a photo into a round or square avatar.', { mount: root => studio(root, { preset: 'profile', round: true }), accept: 'image/*' }),

  post('social-character-counter', 'text-cursor-input', 'Post length checker', 'See whether your words fit each platform.', 'We just shipped something small and useful. Have a look: https://example.com ✨ #launch', s => ({
    rows: [['Characters', graphemes(s).length], ['Words', (s.match(/\S+/g) || []).length], ['Hashtags', (s.match(/(?<![\w&])#[\p{L}\p{N}_]+/gu) || []).length], ['Mentions', (s.match(/(?<![\w.])@[\w.]+/g) || []).length]],
    table: { head: ['Place', 'Used', 'Limit', 'Left'], rows: LIMITS.map(([name, limit, measure]) => { const n = measure ? measure(s) : graphemes(s).length; return [name, n, limit, n > limit ? `${n - limit} over` : limit - n]; }), name: 'limits.csv' },
    after: 'Platforms change their limits and counting rules now and then.',
  }), { label: 'Your post' }),
  post('caption-formatter', 'message-square-text', 'Caption formatter', 'Neat spacing, kept line breaks and hashtags moved to the end.', 'New in the studio today 🌿\nhand dyed linen   #linen #slowmade\n\n\n\nOrders open Friday.  #smallshop', (s, v) => {
    let body = s.replace(/\r/g, ''), found = [];
    if (v.move) body = body.replace(/(?<![\p{L}\p{N}&/])#[\p{L}\p{M}\p{N}_]+/gu, t => { found.push(t); return ''; });
    body = body.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/gm, '').replace(/^[ \t]+/gm, '').replace(/\n{3,}/g, '\n\n').trim();
    const tags = [...new Map(found.map(t => [t.toLowerCase(), t])).values()];
    const text = [body, tags.join(' ')].filter(Boolean).join('\n\n');
    const out = v.keep ? keepBreaks(text) : text;
    return { rows: [['Characters', graphemes(out).length], ['Hashtags', (out.match(/#[\p{L}\p{N}_]+/gu) || []).length]], text: out, name: 'caption.txt', note: graphemes(out).length > 2200 ? 'That is longer than an Instagram caption allows.' : undefined };
  }, { label: 'Caption', fields: [check('move', 'Move hashtags to the end', true), check('keep', 'Keep empty lines on Instagram', true)] }),
  post('line-break-formatter', 'wrap-text', 'Line break keeper', 'Stop apps from squashing the empty lines in a post.', 'First thought.\n\nSecond thought.\n\nThird thought.', (s, v) => ({ text: v.way === 'keep' ? keepBreaks(s) : s.replace(/[⠀​]/g, ''), name: 'post.txt', note: v.way === 'keep' ? 'Empty lines now hold an invisible character. Paste the result as it is.' : undefined }), { label: 'Post', fields: [sel('way', 'Do', [['keep', 'Keep empty lines'], ['remove', 'Take the invisible characters out']])] }),
  post('hashtag-formatter', 'hash', 'Hashtag formatter', 'Turn phrases into clean hashtags without repeats.', 'slow living, hand made\nsmall business\n#Linen, linen', (s, v) => { const r = hashtags(s, { style: v.style, limit: whole(v.limit, 'the limit', 1, 200) }); if (!r.tags.length) throw new Error('Write some words or phrases.'); return { rows: [['Hashtags', r.tags.length], ...(r.dropped ? [['Left out by the limit', r.dropped]] : [])], text: r.tags.join(v.join === 'line' ? '\n' : ' '), name: 'hashtags.txt' }; }, { label: 'One phrase per line or comma', fields: [sel('style', 'Style', [['pascal', '#SlowLiving'], ['camel', '#slowLiving'], ['lower', '#slowliving']]), sel('join', 'Separate with', [['space', 'Spaces'], ['line', 'New lines']]), num('limit', 'At most', 30)] }),
  post('thread-splitter', 'list-ordered', 'Thread splitter', 'Cut long writing into numbered posts at sentence ends.', 'Here is a longer story about keeping things simple. It starts with one small job. Then another. Before long the desk is full, and nothing can be found.\n\nSo we sort a little every day. Ten minutes is plenty. The trick is to begin before it feels necessary, and to stop while it still feels easy. A tidy folder is not the goal; finding things is.', (s, v) => { if (!s.trim()) throw new Error('Paste the writing to split.'); const limit = whole(v.limit, 'the limit', 30, 25000), parts = splitThread(s, limit, { numbers: v.numbers }); return { rows: [['Posts', plural(parts.length, 'post')]], text: parts.join('\n\n———\n\n'), name: 'thread.txt', table: { head: ['Post', 'Length'], rows: parts.map((p, i) => [i + 1, xLength(p)]) } }; }, { label: 'Long writing', fields: [num('limit', 'Characters per post', 280), check('numbers', 'Number the posts', true)] }),
];
