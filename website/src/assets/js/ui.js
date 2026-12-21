// Small building blocks shared by the tools.
import { recent, handoff } from './store.js';

export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter(k => k != null && k !== false));
  return node;
}

export const size = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`;
export const baseName = name => name.replace(/\.[^.]*$/, '') || name;
export const pause = () => new Promise(r => setTimeout(r));

let toolsPromise;
export const toolList = () => toolsPromise ||= fetch('/assets/tools.json').then(r => r.json());

// What the last save() handed to the browser, so a finished job can offer it again.
let saved = null;
export function save(blob, name) {
  saved = { blob, name };
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// Names that never collide inside one ZIP or folder.
export function uniqueName(name, taken) {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem} ${n}${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

// Everything inside dropped folders, each file remembering its path.
async function dropped(transfer) {
  const roots = [...(transfer.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!roots.some(r => r.isDirectory)) return [...transfer.files];
  const out = [];
  const walk = async (entry, path) => {
    if (out.length >= 20000) return;
    if (entry.isFile) {
      const file = await new Promise((res, rej) => entry.file(res, rej));
      Object.defineProperty(file, 'webkitRelativePath', { value: path + file.name, configurable: true });
      out.push(file);
      return;
    }
    const reader = entry.createReader();
    for (;;) {
      // A folder is handed out in batches until an empty one arrives.
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await walk(child, `${path}${entry.name}/`);
    }
  };
  for (const entry of roots) await walk(entry, '');
  return out;
}

// Makes an element accept dragged files.
export function chooseFiles(target, onFiles, { folders = false } = {}) {
  let depth = 0;
  target.addEventListener('dragenter', e => { e.preventDefault(); depth++; target.dataset.over = ''; });
  target.addEventListener('dragover', e => e.preventDefault());
  target.addEventListener('dragleave', () => { if (--depth <= 0) delete target.dataset.over; });
  target.addEventListener('drop', async e => { e.preventDefault(); depth = 0; delete target.dataset.over; onFiles(folders ? await dropped(e.dataTransfer) : [...e.dataTransfer.files]); });
}

// Whether a tool's accept list takes this file. Some systems give HEIC and AVIF no type, so the name counts too.
export const accepts = (accept, f) => !accept || accept.split(',').some(a => {
  a = a.trim();
  return a.endsWith('/*') ? f.type.startsWith(a.slice(0, -1)) || (a === 'image/*' && /\.(heic|heif|avif)$/i.test(f.name)) : a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : f.type === a;
});

// The standard drop area of a tool. Also takes pasted files and files handed over by the home page.
export function dropZone(root, { title, multiple = true, onFiles, accept = root.dataset.accept || '', handoff: takes = true, folder = false }) {
  const input = el('input', { type: 'file', accept: accept || null, multiple, hidden: true });
  const heading = el('h2', {}, title);
  const choose = el('button', { class: 'button button-solid', type: 'button', onclick: () => input.click() }, multiple ? 'Choose files' : 'Choose a file');
  const tree = folder ? el('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, 'data-folder': true }) : null;
  const chooseFolder = folder ? el('button', { class: 'button', type: 'button', onclick: () => tree.click() }, 'Choose a folder') : null;
  const note = el('p', {}, folder ? 'Drop files or folders here. They stay on your device.' : 'Drop here, choose or paste. It stays on your device.');
  const warning = el('p', { class: 'status', role: 'status' });
  const zone = el('div', { class: 'drop' }, heading, note, folder ? el('div', { class: 'row center' }, choose, chooseFolder) : choose, warning, input, tree);
  tree?.addEventListener('change', () => { give([...tree.files]); tree.value = ''; });
  const give = files => {
    const good = files.filter(f => accepts(accept, f));
    warning.textContent = good.length < files.length ? `${files.length - good.length} file(s) skipped: this tool cannot open that type.` : '';
    if (!good.length) return;
    const list = multiple ? good : good.slice(0, 1);
    recent.addFiles(list, root.dataset.tool);
    zone.classList.add('drop-compact');
    heading.textContent = multiple ? 'Add more' : 'Use a different file';
    note.hidden = true;
    onFiles(list);
  };
  input.addEventListener('change', () => { give([...input.files]); input.value = ''; });
  chooseFiles(zone, give, { folders: folder });
  if (takes) document.addEventListener('paste', e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName) && e.clipboardData.files.length) give([...e.clipboardData.files]); });
  zone.reset = () => { zone.classList.remove('drop-compact'); heading.textContent = title; note.hidden = false; warning.textContent = ''; };
  if (takes) queueMicrotask(async () => { const files = await handoff.take(root.dataset.tool); if (files) give(files); });
  return zone;
}

export function segmented(label, options, value, onChange) {
  const group = el('div', { class: 'segmented', role: 'group', 'aria-label': label });
  const buttons = options.map(([v, text, disabled]) => el('button', { type: 'button', 'data-value': v, disabled, onclick: () => { group.value = v; onChange?.(v); } }, text));
  group.append(...buttons);
  Object.defineProperty(group, 'value', { get: () => value, set: v => { value = v; buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === String(v)))); } });
  group.value = value;
  return el('div', { class: 'field' }, el('span', {}, label), group);
}

export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('small', { class: 'hint' }, hint) : null);
export const check = (label, input) => el('label', { class: 'check' }, input, el('span', {}, label));

export function fileRow(file, { note, thumb, onRemove, extra = [] } = {}) {
  const noteEl = el('span', { class: 'file-note' }, note ?? size(file.size));
  const row = el('li', { class: 'file' },
    thumb ? el('img', { src: thumb, alt: '' }) : null,
    el('span', { class: 'file-text' }, el('span', { class: 'file-name', title: file.name }, file.name), noteEl),
    ...extra,
    onRemove ? el('button', { class: 'icon-button icon-button-small', type: 'button', 'aria-label': `Remove ${file.name}`, onclick: onRemove }, '×') : null);
  row.note = (text, error) => { noteEl.textContent = text; error ? noteEl.dataset.error = '' : delete noteEl.dataset.error; };
  return row;
}

// The browser can miss or block an automatic download, so the last file stays one click away.
export function keptDownload() {
  let result = null;
  const node = el('button', { class: 'button button-solid download', type: 'button', hidden: true, 'data-save': true, onclick: () => save(result.blob, result.name) });
  return {
    node,
    hide() { node.hidden = true; },
    start() { saved = null; node.hidden = true; },
    show() { if (!saved) return; result = saved; node.textContent = downloadLabel(result.name, result.blob); node.hidden = false; },
  };
}

// Progress bar, cancel button, status line and the "done" tick of one job.
export function job() {
  const bar = el('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Progress' });
  const status = el('p', { class: 'status', role: 'status' });
  const tick = el('p', { class: 'done', hidden: true }, '✓ Done');
  let cancelled = false, running = false;
  const cancel = el('button', { class: 'button button-small', type: 'button', hidden: true, onclick: () => { cancelled = true; status.textContent = 'Cancelling…'; } }, 'Cancel');
  const again = keptDownload();
  const node = el('div', { class: 'field' }, bar, status, tick, el('div', { class: 'row' }, again.node, cancel));
  return {
    node,
    get running() { return running; },
    clear() { status.textContent = ''; delete status.dataset.error; tick.hidden = true; bar.hidden = true; again.hide(); },
    say(text, error) { status.textContent = text; error ? status.dataset.error = '' : delete status.dataset.error; },
    async run(trigger, work, { cancellable = false } = {}) {
      if (running) return;
      running = true; cancelled = false; this.clear(); again.start();
      trigger.disabled = true; bar.hidden = false; bar.removeAttribute('value'); cancel.hidden = !cancellable;
      try {
        await pause();
        const message = await work({
          step: (done, total, text) => { bar.value = total ? done / total : 0; if (text) status.textContent = text; return pause(); },
          cancelled: () => cancelled,
        });
        if (cancelled) this.say('Cancelled.');
        else { if (message) this.say(message); tick.hidden = false; }
        again.show();
      } catch (error) {
        console.error(error);
        this.say(friendly(error), true);
      } finally {
        running = false; bar.hidden = true; cancel.hidden = true; trigger.disabled = false;
      }
    },
  };
}

export const downloadLabel = (name, blob) => `Download ${(name.match(/\.([a-z0-9]{1,5})$/i)?.[1] || 'file').toUpperCase()} (${size(blob.size)})`;

const friendly = error => {
  const text = String(error?.message || error);
  if (/encrypt|password/i.test(text)) return 'This file is password protected, so it cannot be opened here.';
  if (/memory|allocation|Array buffer/i.test(text)) return 'This is too large for the browser’s memory. Try fewer or smaller files.';
  return `That did not work: ${text}`;
};

// PDFs, archives, pictures and the like would only fill a text box with rubbish.
export const binary = async file => {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const start = String.fromCharCode(...head.slice(0, 5));
  return head.includes(0) || start === '%PDF-' || start.startsWith('PK\u0003\u0004');
};
