// Making and opening ZIPs, and file checksums.
import { el, size, dropZone, fileRow, field, job, save, uniqueName } from '../ui.js';
import { zipBlob, readZip } from '../zip.js';

const root = document.querySelector('.tool');
const mode = root.dataset.mode;
const progress = job();
const list = el('ul', { class: 'files' });

if (mode === 'zip') {
  const files = [];
  const go = el('button', { class: 'button button-solid', type: 'button', onclick: run }, 'Make the ZIP');
  const clear = el('button', { class: 'button', type: 'button', onclick: () => { files.length = 0; progress.clear(); zone.reset(); draw(); } }, 'Clear all');
  const zone = dropZone(root, { title: 'Drop files to pack', onFiles: more => { files.push(...more); progress.clear(); draw(); } });
  const box = el('section', { class: 'box', hidden: true }, list, el('div', { class: 'row' }, go, clear), progress.node);
  root.append(zone, box);
  function draw() {
    box.hidden = !files.length;
    list.replaceChildren(...files.map((f, i) => fileRow(f, { onRemove: () => { if (progress.running) return; files.splice(i, 1); if (!files.length) zone.reset(); progress.clear(); draw(); } })));
  }
  async function run() {
    await progress.run(go, async ({ step, cancelled }) => {
      const taken = new Set();
      const blob = await zipBlob(files.map(f => ({ name: uniqueName(f.name, taken), data: f })), { cancelled, onProgress: (d, t) => step(d, t, `Packing ${size(d)} of ${size(t)}…`) });
      if (!blob) return;
      save(blob, 'files.zip');
      return `Saved files.zip, ${size(blob.size)}.`;
    }, { cancellable: true });
  }
}

if (mode === 'unzip') {
  const zone = dropZone(root, { title: 'Drop a ZIP', multiple: false, onFiles: ([f]) => open(f) });
  const heading = el('h2', {}, 'Inside');
  const box = el('section', { class: 'box', hidden: true }, heading, progress.node, list);
  root.append(zone, box, el('p', { class: 'hint' }, 'Password-protected ZIPs cannot be opened. Very large ones may not fit in the browser’s memory.'));
  async function open(file) {
    if (progress.running) return;
    box.hidden = false; list.replaceChildren(); heading.textContent = file.name;
    await progress.run(el('button', {}), async () => {
      const entries = await readZip(file);
      heading.textContent = `${file.name}: ${entries.length} file${entries.length === 1 ? '' : 's'}`;
      list.replaceChildren(...entries.slice(0, 1000).map(e => el('li', { class: 'file' },
        el('span', { class: 'file-text' }, el('span', { class: 'file-name', title: e.name }, e.name), el('span', { class: 'file-note' }, size(e.data.length))),
        el('button', { class: 'button button-small', type: 'button', onclick: () => save(new Blob([e.data]), e.name.split('/').pop()) }, 'Save'))));
      return entries.length > 1000 ? 'Showing the first 1000.' : '';
    });
  }
}

if (mode === 'hash') {
  const kinds = ['SHA-256', 'SHA-1', 'SHA-512'];
  const results = el('table', { class: 'table' }, el('tbody'));
  const expected = el('input', { class: 'input', type: 'text', spellcheck: 'false', placeholder: 'Paste a checksum to compare', oninput: compare });
  const verdict = el('p', { class: 'status', role: 'status' });
  const zone = dropZone(root, { title: 'Drop a file', multiple: false, onFiles: ([f]) => hash(f) });
  const box = el('section', { class: 'box', hidden: true }, list, progress.node, results, field('Compare with', expected), verdict);
  root.append(zone, box);
  let sums = [];
  function compare() {
    const want = expected.value.trim().toLowerCase();
    const found = sums.find(s => s[1] === want);
    verdict.textContent = !want || !sums.length ? '' : found ? `It matches (${found[0]}).` : 'It does not match.';
    found || !want ? delete verdict.dataset.error : verdict.dataset.error = '';
  }
  async function hash(file) {
    if (progress.running) return;
    box.hidden = false; sums = []; results.tBodies[0].replaceChildren(); verdict.textContent = '';
    list.replaceChildren(fileRow(file, {}));
    await progress.run(el('button', {}), async () => {
      if (file.size > 1.5e9) throw new Error('memory: file too large');
      const data = await file.arrayBuffer();
      for (const kind of kinds) sums.push([kind, [...new Uint8Array(await crypto.subtle.digest(kind, data))].map(b => b.toString(16).padStart(2, '0')).join('')]);
      results.tBodies[0].replaceChildren(...sums.map(([k, v]) => el('tr', {}, el('th', { scope: 'row' }, k), el('td', { class: 'code', 'data-sum': k }, v))));
      compare();
    });
  }
}
