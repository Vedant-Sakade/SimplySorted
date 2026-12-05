// Convert, compress, resize, rotate and clean pictures. Re-drawing a picture drops all hidden details.
import { el, size, baseName, dropZone, segmented, field, check, fileRow, job, save, uniqueName } from '../ui.js';
import { loadImage, encode, render, targetSize, resolutionName, canEncode, MAX_SIDE } from '../imaging.js';

const root = document.querySelector('.tool');
const mode = root.dataset.mode;
const items = [];

const list = el('ul', { class: 'files' });
const preview = el('img', { class: 'preview', alt: 'Preview of the first picture', hidden: true });
const sizeLine = el('p', { class: 'hint', 'data-size-line': true });
const progress = job();
const settings = { format: mode === 'compress' ? 'image/jpeg' : mode === 'convert' ? 'image/png' : 'keep', quality: mode === 'compress' ? 75 : 92, resize: 'percent', percent: mode === 'resize' ? 50 : 100, width: '', height: '', grow: true, sharpen: false, maxSide: 0, turn: 90, flip: 'none' };

const webp = await canEncode('image/webp');
const controls = [];
const qualityLabel = el('span', {}, `Quality ${settings.quality}%`);
const quality = el('input', { type: 'range', min: 10, max: 100, step: 5, value: settings.quality, 'aria-label': 'Quality', oninput: e => { settings.quality = +e.target.value; qualityLabel.textContent = `Quality ${settings.quality}%`; refresh(); } });
const qualityField = el('div', { class: 'field' }, qualityLabel, quality);
const formats = (keep) => [...(keep ? [['keep', 'Same as now']] : []), ['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP', !webp]];
const formatPicker = keep => segmented('Save as', formats(keep), settings.format, v => { settings.format = v; refresh(); });

const percentLabel = el('span', {}, `Scale ${settings.percent}%`);
const percent = el('input', { type: 'range', min: 10, max: 400, step: 5, value: settings.percent, 'aria-label': 'Scale', oninput: e => setPercent(+e.target.value) });
function setPercent(v) { settings.percent = v; percent.value = v; percentLabel.textContent = `Scale ${Math.round(v)}%`; refresh(); }
const jumps = [['2K', 2048], ['QHD', 2560], ['4K', 3840], ['8K', 7680]].map(([name, side]) => el('button', { class: 'button button-small', type: 'button', 'data-jump': side, onclick: () => { const f = items[0]; if (f) setPercent(Math.round(side / Math.max(f.width, f.height) * 1000) / 10); } }, name));
const width = el('input', { class: 'input', type: 'number', min: 1, max: MAX_SIDE, placeholder: 'auto', 'aria-label': 'Width in pixels', oninput: e => { settings.width = e.target.value; refresh(); } });
const height = el('input', { class: 'input', type: 'number', min: 1, max: MAX_SIDE, placeholder: 'auto', 'aria-label': 'Height in pixels', oninput: e => { settings.height = e.target.value; refresh(); } });
const percentBox = el('div', { class: 'field' }, percentLabel, percent, el('div', { class: 'row' }, el('span', { class: 'hint' }, 'Jump to'), ...jumps));
const pixelBox = el('div', { class: 'field', hidden: true },
  el('div', { class: 'row' }, field('Width', width), field('Height', height)),
  el('div', { class: 'row' }, ...[800, 1280, 1920, 2048, 3840, 7680].map(n => el('button', { class: 'button button-small', type: 'button', onclick: () => { const f = items[0]; const tall = f && f.height > f.width; settings.width = tall ? '' : n; settings.height = tall ? n : ''; width.value = settings.width; height.value = settings.height; refresh(); } }, `${n}px`))),
  check('Also grow smaller pictures', el('input', { type: 'checkbox', checked: true, onchange: e => { settings.grow = e.target.checked; refresh(); } })));

if (mode === 'convert') controls.push(formatPicker(false), qualityField);
if (mode === 'compress') controls.push(
  segmented('Save as', [['image/jpeg', 'JPEG'], ['image/webp', 'WebP', !webp]], settings.format, v => { settings.format = v; refresh(); }), qualityField,
  segmented('Longest side', [[0, 'Original'], [3840, '3840'], [2560, '2560'], [1920, '1920'], [1280, '1280'], [800, '800']], 0, v => { settings.maxSide = +v; refresh(); }));
if (mode === 'resize') controls.push(
  segmented('Resize by', [['percent', 'Scale'], ['pixels', 'Pixels']], 'percent', v => { settings.resize = v; percentBox.hidden = v !== 'percent'; pixelBox.hidden = v !== 'pixels'; refresh(); }),
  percentBox, pixelBox, sizeLine,
  check('Sharpen after enlarging', el('input', { type: 'checkbox', onchange: e => { settings.sharpen = e.target.checked; } })),
  el('p', { class: 'hint' }, 'Enlarging adds estimated pixels. It makes a picture bigger, not more detailed.'),
  formatPicker(true), qualityField);
if (mode === 'rotate') controls.push(
  segmented('Turn', [[0, 'None'], [90, 'Right'], [180, 'Half'], [270, 'Left']], 90, v => { settings.turn = +v; refresh(); }),
  segmented('Mirror', [['none', 'None'], ['h', 'Left to right'], ['v', 'Top to bottom']], 'none', v => { settings.flip = v; refresh(); }),
  formatPicker(true), qualityField);
if (mode === 'clean') controls.push(
  el('p', {}, 'Saves a fresh copy of each picture without location, camera, date or other hidden details.'),
  formatPicker(true), qualityField);

const verbs = { convert: 'Convert', compress: 'Compress', resize: 'Resize', rotate: 'Apply', clean: 'Remove details' };
const go = el('button', { class: 'button button-solid', type: 'button', disabled: true, onclick: run }, verbs[mode]);
const clear = el('button', { class: 'button', type: 'button', onclick: () => { items.splice(0).forEach(i => URL.revokeObjectURL(i.url)); progress.clear(); zone.reset(); draw(); } }, 'Clear all');
const zone = dropZone(root, { title: 'Drop pictures', onFiles: add });
const work = el('div', { class: 'work', hidden: true },
  el('section', { class: 'box' }, el('h2', {}, 'Pictures'), preview, list),
  el('section', { class: 'box' }, el('h2', {}, 'Settings'), ...controls, el('div', { class: 'row' }, go, clear), progress.node));
root.append(zone, work);

async function add(files) {
  const failed = [];
  for (const file of files) {
    try {
      const bitmap = await loadImage(file);
      const item = { file, width: bitmap.width, height: bitmap.height, url: URL.createObjectURL(file) };
      bitmap.close?.();
      items.push(item);
    } catch { failed.push(file.name); }
  }
  progress.clear();
  draw();
  if (failed.length) { work.hidden = false; progress.say(`Could not open: ${failed.join(', ')}. HEIC photos open only in Safari.`, true); }
}

function draw() {
  work.hidden = !items.length;
  go.disabled = !items.length;
  preview.hidden = !items.length;
  if (items[0]) preview.src = items[0].url;
  list.replaceChildren(...items.map(item => item.row = fileRow(item.file, { thumb: item.url, note: `${item.width} × ${item.height} px, ${size(item.file.size)}`, onRemove: () => { if (progress.running) return; URL.revokeObjectURL(item.url); items.splice(items.indexOf(item), 1); progress.clear(); if (!items.length) zone.reset(); draw(); } })));
  refresh();
}

function plan(item) {
  if (mode === 'resize') return settings.resize === 'percent'
    ? targetSize(item, { percent: settings.percent })
    : targetSize(item, { width: +settings.width, height: +settings.height, grow: settings.grow });
  if (mode === 'compress' && settings.maxSide) return targetSize(item, { width: settings.maxSide, height: settings.maxSide, grow: false });
  return { width: item.width, height: item.height, capped: false };
}

function refresh() {
  if (!progress.running) { progress.clear(); items.forEach(i => i.row?.note(`${i.width} × ${i.height} px, ${size(i.file.size)}`)); }
  const type = settings.format === 'keep' ? items[0]?.file.type : settings.format;
  qualityField.hidden = type === 'image/png';
  const first = items[0];
  if (!first || mode !== 'resize') return;
  const t = plan(first);
  const name = resolutionName(Math.max(t.width, t.height));
  sizeLine.textContent = `${first.width} × ${first.height} → ${t.width} × ${t.height} px${name ? `, ${name}` : ''}${t.capped ? `. Limited to ${MAX_SIDE} px.` : t.width * t.height > 40e6 ? '. Very large: this may take a while.' : ''}`;
}

const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function run() {
  await progress.run(go, async ({ step, cancelled }) => {
    const results = [], taken = new Set();
    let before = 0, after = 0, failures = 0;
    for (const [n, item] of items.entries()) {
      if (cancelled()) return;
      await step(n, items.length, `Working on ${n + 1} of ${items.length}…`);
      try {
        let type = settings.format === 'keep' ? item.file.type : settings.format;
        if (!extensions[type] || (type === 'image/webp' && !webp)) type = 'image/png';
        const t = plan(item);
        const bitmap = await loadImage(item.file);
        const canvas = render(bitmap, t.width, t.height, { turn: mode === 'rotate' ? settings.turn : 0, flip: mode === 'rotate' ? settings.flip : 'none', background: type === 'image/jpeg' ? '#fff' : null, sharpen: mode === 'resize' && settings.sharpen && t.width > item.width });
        bitmap.close?.();
        const blob = await encode(canvas, type, settings.quality / 100);
        const suffix = { compress: '-compressed', resize: `-${canvas.width}x${canvas.height}`, rotate: '-turned', clean: '-clean', convert: '' }[mode];
        results.push({ name: uniqueName(`${baseName(item.file.name)}${suffix}.${extensions[type]}`, taken), blob });
        before += item.file.size; after += blob.size;
        const change = Math.round((1 - blob.size / item.file.size) * 100);
        item.row.note(`Done: ${canvas.width} × ${canvas.height} px, ${size(blob.size)} (${change >= 0 ? `${change}% smaller` : `${-change}% larger`})`);
        canvas.width = canvas.height = 0;
      } catch (error) {
        console.error(error); failures++;
        item.row.note('Could not process this picture. It may be too large for the browser.', true);
      }
    }
    if (!results.length) throw new Error('no picture could be processed');
    if (results.length === 1) save(results[0].blob, results[0].name);
    else {
      await step(items.length, items.length, 'Packing the ZIP…');
      const { zipBlob } = await import('../zip.js');
      save(await zipBlob(results.map(r => ({ name: r.name, data: r.blob }))), `pictures-${verbs[mode].toLowerCase().replace(/ /g, '-')}.zip`);
    }
    return `Saved ${results.length} picture${results.length === 1 ? '' : 's'}: ${size(before)} → ${size(after)}.${failures ? ` ${failures} failed.` : ''}`;
  }, { cancellable: items.length > 1 });
}
