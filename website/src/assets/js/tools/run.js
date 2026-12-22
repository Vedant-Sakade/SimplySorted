// Draws any tool that is described by fields and a run() function, or hands the page to its mount().
import { el, size, save, dropZone, field, check, uniqueName, binary, downloadLabel, segmented } from '../ui.js';

const root = document.querySelector('.tool');
const { kit, tool: id } = root.dataset;

(async () => {
  try {
    const def = (await import(`../kits/${kit}.js`)).default.find(t => t.id === id);
    if (def.mount) await def.mount(root, def);
    else await form(root, def);
    root.dataset.ready = '';
  } catch (error) {
    console.error(error);
    root.append(el('p', { class: 'status', 'data-error': true, role: 'alert' }, `This tool could not start: ${error.message || error}`));
  }
})();

const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const startValue = f => f.value === '' && f.type === 'date' ? today()
  : f.value === '' && f.type === 'datetime-local' ? `${today()}T${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`
  : typeof f.value === 'function' ? f.value() : f.value;

// Builds the control for one field. Returns { node, get(), set() }.
export function control(f, changed, { first = false } = {}) {
  if (f.type === 'file') {
    let files = [];
    const list = el('ul', { class: 'files' });
    const zone = dropZone(root, {
      title: f.label, multiple: !!f.multiple, accept: f.accept, handoff: first, folder: !!f.folder,
      onFiles: added => { files = f.multiple ? [...files, ...added] : added.slice(0, 1); draw(); changed(true); },
    });
    const SHOWN = 40;
    const player = el('div', { class: 'player' });
    let urls = [];
    const link = file => { const u = URL.createObjectURL(file); urls.push(u); return u; };
    // One chosen picture, video or sound can be seen or played before anything is run.
    const show = () => {
      urls.forEach(URL.revokeObjectURL); urls = [];
      const file = f.multiple ? null : files[0], kind = file?.type.split('/')[0];
      player.replaceChildren(...(kind === 'video' || kind === 'audio' ? [el(kind, { controls: true, playsinline: true, preload: 'metadata', src: link(file), onerror: e => e.target.remove() })]
        : kind === 'image' ? [el('img', { class: 'preview', src: link(file), alt: 'The file you chose', onerror: e => e.target.remove() })] : []));
    };
    const draw = () => { show(); list.replaceChildren(...files.slice(0, SHOWN).map((file, i) => el('li', { class: 'file' },
      f.multiple && file.type.startsWith('image/') ? el('img', { src: link(file), alt: '' }) : null,
      el('span', { class: 'file-text' }, el('span', { class: 'file-name', title: file.webkitRelativePath || file.name }, file.webkitRelativePath || file.name), el('span', { class: 'file-note' }, size(file.size))),
      el('button', { class: 'icon-button icon-button-small', type: 'button', 'aria-label': `Remove ${file.name}`, onclick: () => { files.splice(i, 1); if (!files.length) zone.reset(); draw(); changed(true); } }, '×'))),
      ...(files.length > SHOWN ? [el('li', { class: 'file' }, el('span', { class: 'file-text' }, el('span', { class: 'file-note' }, `and ${files.length - SHOWN} more, ${files.length} files in all`)), el('button', { class: 'button button-small', type: 'button', onclick: () => { files = []; zone.reset(); draw(); changed(true); } }, 'Remove all'))] : [])); };
    return { node: el('div', { class: 'field', 'data-field': f.id }, zone, list, player), get: () => f.multiple ? files : files[0] ?? null, missing: () => !f.optional && !files.length };
  }

  const value = startValue(f);
  if (f.type === 'check') {
    const input = el('input', { type: 'checkbox', 'data-id': f.id });
    input.checked = !!value;
    input.addEventListener('change', () => changed(true));
    return { node: check(f.label, input), get: () => input.checked, set: v => { input.checked = v; } };
  }
  // A few short choices are quicker as buttons than as a drop-down.
  if (f.type === 'sel' && f.choices.length <= 5 && f.choices.reduce((n, [, text]) => n + String(text).length, 0) <= 40) {
    const node = segmented(f.label, f.choices, String(value), () => changed(true));
    const group = node.querySelector('.segmented');
    group.dataset.id = f.id;
    if (f.hint) node.append(el('small', { class: 'hint' }, f.hint));
    return { node, get: () => String(group.value), set: v => { group.value = v; } };
  }
  if (f.type === 'sel') {
    const input = el('select', { class: 'input', 'data-id': f.id }, ...f.choices.map(([v, text]) => el('option', { value: v }, text)));
    input.value = value;
    input.addEventListener('change', () => changed(true));
    return { node: field(f.label, input, f.hint), get: () => input.value, set: v => { input.value = v; } };
  }
  if (f.type === 'area') {
    const input = el('textarea', { class: `input${f.prose ? '' : ' mono'}${f.rows && f.rows < 6 ? ' short' : ''}`, 'data-id': f.id, rows: f.rows || 11, spellcheck: f.prose ? 'true' : 'false', 'aria-label': f.label, placeholder: f.placeholder || 'Type or paste here' });
    input.value = value;
    input.addEventListener('input', () => changed(false));
    const load = async file => {
      if (!file) return;
      if (file.size > 8e6) return alert('That file is larger than 8 MB, which is too much for a text box.');
      if (await binary(file)) return alert(`${file.name} is not a text file, so it cannot be opened in this box.`);
      input.value = await file.text(); changed(true);
    };
    const picker = el('input', { type: 'file', hidden: true });
    picker.addEventListener('change', () => { load(picker.files[0]); picker.value = ''; });
    input.addEventListener('dragover', e => e.preventDefault());
    input.addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); load(e.dataTransfer.files[0]); } });
    const node = el('div', { class: 'field' },
      el('div', { class: 'box-head' }, el('span', {}, f.label), el('span', { class: 'row' },
        el('button', { class: 'button button-small', type: 'button', onclick: () => picker.click() }, 'Open file'),
        el('button', { class: 'button button-small', type: 'button', onclick: () => { input.value = ''; changed(true); input.focus(); } }, 'Clear'))),
      input, picker);
    return { node, get: () => input.value, set: v => { input.value = v; }, load };
  }
  if (f.type === 'range') {
    const input = el('input', { type: 'range', min: f.min, max: f.max, step: f.step, 'data-id': f.id, 'aria-label': f.label });
    const exact = el('input', { class: 'input', type: 'number', min: f.min, max: f.limit ?? f.max, step: 'any', 'aria-label': `${f.label}, exact value` });
    // The value is kept apart from the slider: a typed number is not rounded to a step, and one past the end stretches the slider.
    let current;
    const move = v => { current = v; input.max = Math.max(f.max, Math.min(f.limit ?? f.max, v)); input.value = v; };
    const set = v => { move(Number(v)); exact.value = current; };
    set(value);
    input.addEventListener('input', () => { current = Number(input.value); exact.value = current; changed(false); });
    exact.addEventListener('input', () => { const n = Number(exact.value); if (exact.value === '' || n < f.min || n > (f.limit ?? f.max)) return; move(n); changed(false); });
    exact.addEventListener('change', () => { exact.value = current; });
    return { node: el('div', { class: 'field' }, el('span', {}, f.label), el('span', { class: 'range' }, input, exact), f.hint ? el('small', { class: 'hint' }, f.hint) : null), get: () => current, set };
  }
  if (f.type === 'color') {
    const input = el('input', { type: 'color', class: 'input', 'data-id': f.id, 'aria-label': f.label });
    const hex = el('input', { class: 'input mono', type: 'text', maxlength: 7, spellcheck: 'false', autocomplete: 'off', 'aria-label': `${f.label}, hex code` });
    const set = v => { input.value = v; hex.value = input.value; };
    set(value);
    input.addEventListener('input', () => { hex.value = input.value; changed(false); });
    hex.addEventListener('input', () => { const v = hex.value.trim().replace(/^#?/, '#'); if (!/^#[0-9a-f]{6}$/i.test(v)) return; input.value = v; changed(false); });
    hex.addEventListener('change', () => { hex.value = input.value; });
    return { node: el('div', { class: 'field' }, el('span', {}, f.label), el('span', { class: 'colour-pair' }, input, hex)), get: () => input.value, set };
  }
  if (f.scrub) {
    // A time typed by hand, with a slider over the file's length once that is known.
    const input = el('input', { class: 'input', type: 'text', 'data-id': f.id, 'aria-label': f.label, placeholder: f.placeholder, autocomplete: 'off', spellcheck: 'false' });
    const slider = el('input', { type: 'range', min: 0, step: .01, hidden: true, 'data-id': `${f.id}-slider`, 'aria-label': `${f.label}, slider` });
    input.value = value;
    const seconds = text => text.trim().split(':').reduce((total, part) => total * 60 + Number(part), 0);
    const place = () => { const t = input.value.trim() ? seconds(input.value) : f.scrub === 'end' ? Number(slider.max) : 0; if (Number.isFinite(t)) slider.value = t; };
    input.addEventListener('input', () => { place(); changed(false); });
    slider.addEventListener('input', () => { const t = Math.round(slider.value * 100) / 100; input.value = `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`; changed(false); });
    const length = total => { slider.hidden = !total; if (total) { slider.max = total; place(); } };
    return { node: el('div', { class: 'field' }, el('span', {}, f.label), input, slider), get: () => input.value, set: v => { input.value = v; place(); }, length };
  }
  const type = { line: 'text', num: 'number' }[f.type] || f.type;
  const input = el('input', { class: `input${f.mono ? ' mono' : ''}`, type, 'data-id': f.id, step: type === 'number' ? f.step || 'any' : type === 'time' ? f.step : null, 'aria-label': type === 'password' ? f.label : null, min: f.min, max: f.max, placeholder: f.placeholder, autocomplete: 'off', spellcheck: 'false' });
  input.value = value;
  input.addEventListener('input', () => changed(false));
  if (f.type === 'password') {
    const show = el('button', { class: 'button button-small', type: 'button', 'aria-pressed': 'false', onclick: () => { const open = input.type === 'password'; input.type = open ? 'text' : 'password'; show.textContent = open ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(open)); } }, 'Show');
    return { node: el('div', { class: 'field' }, el('div', { class: 'box-head' }, el('span', {}, f.label), show), input), get: () => input.value, set: v => { input.value = v; } };
  }
  const get = f.type === 'num' ? () => input.value.trim() === '' ? NaN : Number(input.value) : () => input.value;
  return { node: field(f.label, input, f.hint), get, set: v => { input.value = v; } };
}

async function form(root, def) {
  const fields = def.fields || [];
  const big = fields.filter(f => f.type === 'area' || f.type === 'file');
  const small = fields.filter(f => !big.includes(f));
  const out = el('div', { class: 'result field', 'aria-live': 'polite' });
  const status = el('p', { class: 'status', role: 'status' });
  const bar = el('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Progress' });

  let timer, round = 0, busy = false, again = false;
  const changed = now => {
    measure();
    if (def.manual) { out.replaceChildren(); status.textContent = ''; return; }
    clearTimeout(timer); timer = setTimeout(go, now ? 0 : 180);
  };
  const controls = new Map();
  let firstFile = true;
  for (const f of fields) {
    const c = control(f, changed, { first: f.type === 'file' && firstFile });
    if (f.type === 'file') firstFile = false;
    controls.set(f.id, c);
  }
  const values = () => Object.fromEntries([...controls].map(([k, c]) => [k, c.get()]));

  // Time sliders need to know how long the chosen file is.
  let timed = null;
  function measure() {
    const sliders = fields.filter(f => f.scrub).map(f => controls.get(f.id));
    const file = sliders.length ? controls.get(fields.find(f => f.type === 'file').id)?.get() : null;
    if (!sliders.length || file === timed) return;
    timed = file;
    for (const c of sliders) c.length(0);
    if (!file) return;
    // A video element also reads the length of sound files.
    const player = el('video', { preload: 'metadata' }), done = () => URL.revokeObjectURL(player.src);
    player.addEventListener('loadedmetadata', () => { if (timed === file && Number.isFinite(player.duration)) for (const c of sliders) c.length(player.duration); done(); });
    player.addEventListener('error', done);
    player.src = URL.createObjectURL(file);
  }

  const button = def.button || def.manual ? el('button', { class: 'button button-solid', type: 'button', 'data-run': true, onclick: () => go() }, def.button || 'Run') : null;

  async function go() {
    // Only one run at a time; a change made during a run starts one more afterwards.
    if (busy) { again = true; return; }
    const missing = [...controls.values()].some(c => c.missing?.());
    const mine = ++round;
    status.textContent = ''; delete status.dataset.error;
    if (missing) { out.replaceChildren(el('p', { class: 'hint' }, 'Add a file to see the result.')); return; }
    busy = true; if (button) button.disabled = true;
    const slow = setTimeout(() => { bar.hidden = false; bar.removeAttribute('value'); }, 250);
    try {
      const result = await def.run(values(), {
        step: async (done, total, text) => { bar.hidden = false; bar.value = total ? done / total : 0; if (text) status.textContent = text; await new Promise(r => setTimeout(r)); },
        set: (key, v) => controls.get(key)?.set(v),
      });
      if (mine === round) { status.textContent = ''; render(out, result, def); }
    } catch (error) {
      console.warn(error);
      out.replaceChildren();
      status.textContent = error.message || String(error); status.dataset.error = '';
    } finally {
      clearTimeout(slow); bar.hidden = true; busy = false; if (button) button.disabled = false;
      if (again) { again = false; changed(true); }
    }
  }

  const options = small.length ? el('div', { class: 'options' }, ...small.map(f => {
    const node = controls.get(f.id).node;
    if (f.wide) node.classList.add('wide');
    return node;
  })) : null;
  const input = el('section', { class: 'box', 'aria-label': 'Input' }, ...big.map(f => controls.get(f.id).node), options, button ? el('div', { class: 'row' }, button) : null, def.help ? el('p', { class: 'hint' }, def.help) : null);
  const output = el('section', { class: 'box', 'aria-label': 'Result' }, el('h2', {}, def.resultTitle || 'Result'), bar, status, out);
  root.append(fields.length || button ? el('div', { class: `work${def.stack ? ' stack' : ''}` }, input, output) : el('div', { class: 'work stack' }, output));

  // A file dropped on the home page lands in the first text box when the tool has no file field.
  const firstArea = fields.find(f => f.type === 'area');
  if (def.accept != null && firstFile && firstArea) {
    const { handoff } = await import('../store.js');
    const files = await handoff.take(def.id);
    if (files) await controls.get(firstArea.id).load(files[0]);
  }
  if (!def.manual) await go();
  else if ([...controls.values()].some(c => c.missing?.())) out.replaceChildren(el('p', { class: 'hint' }, 'Add a file, then press the button.'));
  else out.replaceChildren(el('p', { class: 'hint' }, 'Press the button when you are ready.'));
}

/* results */
// One branch of a JSON tree. Children are drawn the first time a branch is opened.
function branch(name, value, depth) {
  const label = name === null ? '' : `${name}: `;
  if (!value || typeof value !== 'object') return el('div', { class: 'twig' }, el('span', { class: 'hint' }, label), el('span', {}, JSON.stringify(value)));
  const entries = Object.entries(value);
  const node = el('details', {}, el('summary', {}, el('span', { class: 'hint' }, label), Array.isArray(value) ? `[ ${entries.length} ]` : `{ ${entries.length} }`));
  const fill = () => { if (node.dataset.filled) return; node.dataset.filled = '1'; node.append(...entries.slice(0, 500).map(([k, v]) => branch(k, v, depth + 1))); if (entries.length > 500) node.append(el('p', { class: 'hint' }, `${entries.length - 500} more not shown.`)); };
  node.addEventListener('toggle', fill);
  if (depth < 2) { node.open = true; fill(); }
  return node;
}

const copyButton = (text, label = 'Copy') => {
  const b = el('button', { class: 'button button-small', type: 'button', 'data-copy': true, onclick: async () => {
    try { await navigator.clipboard.writeText(typeof text === 'function' ? text() : text); b.textContent = 'Copied'; }
    catch { b.textContent = 'Could not copy'; }
    setTimeout(() => { b.textContent = label; }, 1400);
  } }, label);
  return b;
};
// A value that copies when it is tapped.
const tapValue = (label, text) => {
  if (!text) return text;
  const b = el('button', { class: 'tap', type: 'button', 'data-copy': true, title: 'Copy', 'aria-label': `Copy ${label}: ${text}`, onclick: async () => {
    try { await navigator.clipboard.writeText(text); b.dataset.said = 'Copied'; }
    catch { b.dataset.said = 'Could not copy'; }
    setTimeout(() => { delete b.dataset.said; }, 1400);
  } }, text);
  return b;
};
const saveButton = (label, make, name, main) => el('button', { class: `button ${main ? 'button-solid download' : 'button-small'}`, type: 'button', 'data-save': true, onclick: async () => save(await make(), name) }, label);
const csvCell = v => /[",\n\r]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
const objectUrls = new WeakMap();
const urlFor = (holder, blob) => { const u = URL.createObjectURL(blob); const list = objectUrls.get(holder) || []; list.push(u); objectUrls.set(holder, list); return u; };

// Draws an SVG (by object URL) onto a canvas and returns it as a PNG.
export const rasterise = (src, scale = 1) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('The picture is too large for this browser.')), 'image/png');
  };
  img.onerror = () => reject(new Error('That SVG could not be drawn.'));
  img.src = src;
});

export function render(out, result, def = {}) {
  (objectUrls.get(out) || []).forEach(URL.revokeObjectURL); objectUrls.delete(out);
  if (result == null) return out.replaceChildren();
  const r = typeof result === 'string' ? { text: result } : result;
  const parts = [];

  if (r.headline) parts.push(el('div', { class: 'headline', 'data-headline': true }, el('b', {}, tapValue(r.headline[1] || 'the result', String(r.headline[0]))), r.headline[1] ? el('span', {}, r.headline[1]) : null));
  if (r.note) parts.push(el('p', { class: 'notice' }, r.note));
  if (r.rows?.length) parts.push(el('dl', { class: 'stats' }, ...r.rows.map(([k, v]) => el('div', {}, el('dt', {}, String(k)), el('dd', {}, tapValue(String(k), String(v)))))));
  if (r.stage) {
    const stage = el('div', { class: 'stage' });
    stage.style.cssText = r.stage.background || '';
    const sample = el('div', {}, r.stage.content || '');
    sample.style.cssText = r.stage.style || '';
    stage.append(sample);
    parts.push(stage);
  }
  if (r.swatches?.length) parts.push(el('ul', { class: 'swatches' }, ...r.swatches.map(s => {
    const [color, label] = Array.isArray(s) ? s : [s, s];
    const chip = el('span'); chip.style.background = color;
    const b = el('button', { type: 'button', title: `Copy ${color}`, onclick: async () => { try { await navigator.clipboard.writeText(color); b.lastChild.textContent = 'Copied'; setTimeout(() => { b.lastChild.textContent = label; }, 1000); } catch {} } }, chip, el('b', {}, label));
    return el('li', {}, b);
  })));
  if (r.canvas) {
    r.canvas.classList.add('preview');
    parts.push(r.canvas, el('div', { class: 'row' }, saveButton('Download PNG', () => new Promise(res => r.canvas.toBlob(res, 'image/png')), r.name || `${def.id || 'image'}.png`)));
  }
  if (r.svg) {
    const blob = new Blob([r.svg], { type: 'image/svg+xml' });
    const src = urlFor(out, blob);
    parts.push(el('img', { class: 'preview', src, alt: 'Preview' }), el('div', { class: 'row' }, r.png ? saveButton('Download PNG', () => rasterise(src), r.png) : null, saveButton('Download SVG', () => blob, r.svgName || `${def.id || 'image'}.svg`), copyButton(r.svg, 'Copy SVG')));
  }
  if (r.media) {
    const { blob, name, kind } = r.media;
    const src = urlFor(out, blob);
    parts.push(kind === 'image' ? el('img', { class: 'preview', src, alt: 'Result' }) : el(kind, { controls: true, src, playsinline: true, loop: !!r.media.loop }),
      el('div', { class: 'row' }, saveButton(`Download (${size(blob.size)})`, () => blob, name)));
  }
  if (r.html != null) {
    // A sandbox without permissions: the preview can show markup but cannot run anything.
    const frame = el('iframe', { class: 'frame', sandbox: '', title: 'Preview' });
    frame.srcdoc = r.html;
    parts.push(frame);
  }
  if (r.tree !== undefined) parts.push(el('div', { class: 'tree scroll' }, branch(null, r.tree, 0)));
  if (r.table) {
    const { head, rows, name } = r.table;
    const shown = rows.slice(0, 500);
    // In a table of pairs, copy the thing itself: not how often it appears or how long it is.
    const wanted = /^(Times|Times used|Count|Length|Problem)$/.test(head?.[1]) ? 0 : 1;
    parts.push(el('div', { class: 'scroll' }, el('table', { class: 'table' },
      head ? el('thead', {}, el('tr', {}, ...head.map(h => el('th', {}, String(h))))) : null,
      el('tbody', {}, ...shown.map(row => el('tr', {}, ...row.map((c, i) => el('td', {}, row.length === 2 && i === wanted ? tapValue(String(row[1 - i]), String(c ?? '')) : String(c ?? '')))))))));
    if (rows.length > shown.length) parts.push(el('p', { class: 'hint' }, `Showing the first ${shown.length} of ${rows.length} rows.`));
    const csv = () => [head, ...rows].filter(Boolean).map(row => row.map(csvCell).join(',')).join('\n');
    if (r.text == null) parts.push(el('div', { class: 'row' }, copyButton(csv, 'Copy as CSV'), saveButton('Download CSV', () => new Blob([csv()], { type: 'text/csv' }), name || `${def.id}.csv`)));
  }
  if (r.copies) {
    // One result per line, each copied with one tap.
    parts.push(el('ul', { class: 'copies' }, ...r.copies.map(([label, value]) => {
      const mark = el('span', {}, 'Copy');
      const row = el('button', { type: 'button', 'data-copy': true, 'aria-label': `Copy ${label}`, disabled: !value, onclick: async () => {
        try { await navigator.clipboard.writeText(value); mark.textContent = 'Copied'; }
        catch { mark.textContent = 'Could not copy'; }
        setTimeout(() => { mark.textContent = 'Copy'; }, 1400);
      } }, el('small', {}, label), mark, el('b', {}, value));
      return el('li', {}, row);
    })));
    if (r.name && r.copies.some(([, value]) => value)) parts.push(el('div', { class: 'row' }, saveButton('Download all', () => new Blob([r.copies.map(([label, value]) => `${label}: ${value}`).join('\n')], { type: 'text/plain' }), r.name)));
  }
  if (r.text != null) {
    const text = String(r.text);
    const box = el('textarea', { class: `input${def.prose ? '' : ' mono'}${r.short || (!text.includes('\n') && text.length < 160) ? ' short' : ''}`, readonly: true, 'aria-label': 'Output', 'data-output': true, rows: r.short ? 3 : Math.min(16, Math.max(3, text.split('\n').length + 1)) });
    box.value = text;
    const name = r.name || def.fileName || `${def.id || 'result'}.txt`;
    const actions = el('div', { class: 'row' }, copyButton(text), saveButton('Download', () => new Blob([text], { type: r.mime || 'text/plain' }), name));
    // With nothing to show there is nothing to copy or save.
    if (!text) { box.placeholder = 'Nothing to show'; for (const b of actions.children) b.disabled = true; }
    parts.push(box, actions);
  }
  if (r.files?.length) {
    parts.push(el('ul', { class: 'files' }, ...r.files.slice(0, 100).map(f => el('li', { class: 'file' },
      f.blob.type.startsWith('image/') ? el('img', { src: urlFor(out, f.blob), alt: '' }) : null,
      el('span', { class: 'file-text' }, el('span', { class: 'file-name', title: f.name }, f.name), el('span', { class: 'file-note' }, f.note || size(f.blob.size))),
      r.files.length > 1 ? saveButton('Download', () => f.blob, f.name) : null))));
    if (r.files.length === 1) { const [f] = r.files; parts.push(el('div', { class: 'row' }, saveButton(downloadLabel(f.name, f.blob), () => f.blob, f.name, true))); }
    if (r.files.length > 1) parts.push(el('div', { class: 'row' }, el('button', { class: 'button button-solid', type: 'button', 'data-save': true, onclick: async () => {
      const { zipBlob } = await import('../zip.js');
      const taken = new Set();
      save(await zipBlob(r.files.map(f => ({ name: uniqueName(f.name, taken), data: f.blob }))), r.zipName || `${def.id}.zip`);
    } }, `Download all ${r.files.length} as ZIP`)));
  }
  if (r.after) parts.push(el('p', { class: 'hint' }, r.after));
  out.replaceChildren(...parts);
}
