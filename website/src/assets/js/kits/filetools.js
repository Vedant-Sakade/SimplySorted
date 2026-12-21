// Looking inside, comparing, renaming and sorting through files.
import { tool, line, num, sel, check, color, range, file, whole, plural, utf8 } from './f.js';
import { identify, extensionOf, isText, hexDump, findBytes, digest } from './filemagic.js';
import { unhex } from './dev-encode.js';
import { lineDiff } from './diff.js';
import { el, size, baseName, uniqueName, dropZone, field, save, segmented, job, fileRow } from '../ui.js';

const files = (id, icon, name, desc, more) => tool(id, 'files', icon, name, desc, { accept: '', ...more });
const many = (label = 'Drop files') => file('files', label, '', { multiple: true, folder: true });
const one = (label = 'Drop a file') => file('files', label, '');
const pathOf = f => f.webkitRelativePath || f.name;
const day = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const percent = (part, all) => all ? `${(part / all * 100).toFixed(1)}%` : '0%';
const MAX_HASH = 1e9;

/* renaming */
const words = s => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const CASES = {
  keep: ['As it is', s => s], lower: ['small letters', s => s.toLowerCase()], upper: ['CAPITALS', s => s.toUpperCase()],
  title: ['Title Case', s => words(s).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ')],
  kebab: ['with-hyphens', s => words(s).join('-').toLowerCase()], snake: ['with_underscores', s => words(s).join('_').toLowerCase()],
};
export function newNames(list, v) {
  const taken = new Set(), start = whole(v.start, 'the first number', 0, 1e9), pad = whole(v.pad, 'the number of digits', 1, 10);
  return list.map((f, i) => {
    const ext = extensionOf(f.name), raw = ext ? f.name.slice(0, -ext.length - 1) : f.name;
    let stem = v.find ? raw.split(v.find).join(v.replace) : raw;
    stem = CASES[v.casing][1](stem);
    let name = v.pattern.replace(/\{(name|n|date|ext|size)\}/g, (_, key) => ({ name: stem, n: String(start + i).padStart(pad, '0'), date: day(f.lastModified), ext, size: f.size })[key]);
    name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '') || `file-${i + 1}`;
    const end = v.extension === 'upper' ? ext.toUpperCase() : v.extension === 'keep' ? (ext ? f.name.slice(-ext.length) : '') : ext;
    return uniqueName(end ? `${name}.${end}` : name, taken);
  });
}

async function pictures(v, ctx) {
  const { loadImage, targetSize, render, encode } = await import('../imaging.js');
  const out = [], taken = new Set(), failed = [];
  const side = v.side === '' || Number.isNaN(v.side) ? 0 : whole(v.side, 'the longest side', 1, 16000);
  let before = 0, after = 0;
  for (const [i, f] of v.files.entries()) {
    await ctx.step(i, v.files.length, `Working on ${i + 1} of ${v.files.length}…`);
    try {
      const bitmap = await loadImage(f);
      const t = side ? targetSize(bitmap, { width: side, height: side, grow: false }) : { width: bitmap.width, height: bitmap.height };
      let type = v.format === 'keep' ? f.type : v.format;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) type = 'image/png';
      const canvas = render(bitmap, t.width, t.height, { background: type === 'image/jpeg' ? v.matte || '#fff' : null });
      bitmap.close?.();
      const blob = await encode(canvas, type, v.quality / 100);
      const stem = v.name.trim() ? v.name.trim().replace(/[\\/:*?"<>|]/g, '-') + `-${String(i + 1).padStart(3, '0')}` : baseName(f.name);
      out.push({ name: uniqueName(`${stem}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type]}`, taken), blob, note: `${canvas.width} × ${canvas.height}, ${size(blob.size)}` });
      before += f.size; after += blob.size;
      canvas.width = canvas.height = 0;
    } catch (error) { console.warn(error); failed.push(f.name); }
  }
  if (!out.length) throw new Error('None of these could be opened as pictures. HEIC photos open only in Safari.');
  return { rows: [['Pictures', out.length], ['Before', size(before)], ['After', size(after)]], note: failed.length ? `Could not open: ${failed.join(', ')}` : undefined, files: out, zipName: 'pictures.zip' };
}

/* ZIP: open one and take what you need, or make a new one */
const safePath = name => name.split(/[\\/]+/).filter(p => p && p !== '.' && p !== '..').join('/') || 'file';
function zipTool(root) {
  const area = el('div', { class: 'work stack' });
  const extract = el('div', { class: 'work stack' }), create = el('div', { class: 'work stack', hidden: true });
  const pick = segmented('What to do', [['extract', 'Open a ZIP'], ['create', 'Make a ZIP']], 'extract', v => { extract.hidden = v !== 'extract'; create.hidden = v !== 'create'; });
  area.append(pick, extract, create);
  root.append(area);

  let entries = [];
  const chosen = new Set(), list = el('ul', { class: 'files' }), told = el('p', { class: 'status', role: 'status' });
  const take = el('button', { class: 'button button-solid', type: 'button', onclick: async () => {
    const picked = entries.filter((_, i) => chosen.has(i));
    if (picked.length === 1) return save(new Blob([picked[0].data]), safePath(picked[0].name).split('/').pop());
    const { zipBlob } = await import('../zip.js');
    save(await zipBlob(picked.map(e => ({ name: safePath(e.name), data: new Blob([e.data]) }))), 'selection.zip');
  } }, 'Save selected');
  const all = el('button', { class: 'button', type: 'button', onclick: () => { const every = chosen.size < entries.length; chosen.clear(); if (every) entries.forEach((_, i) => chosen.add(i)); draw(); } }, 'Select all or none');
  const box = el('section', { class: 'box', hidden: true }, told, el('div', { class: 'row' }, take, all), list);
  const draw = () => {
    take.disabled = !chosen.size;
    told.textContent = `${plural(entries.length, 'file')}, ${chosen.size} selected${entries.length > 2000 ? '. Showing the first 2,000.' : ''}`;
    list.replaceChildren(...entries.slice(0, 2000).map((e, i) => {
      const tick = el('input', { type: 'checkbox', 'aria-label': e.name }); tick.checked = chosen.has(i);
      tick.addEventListener('change', () => { tick.checked ? chosen.add(i) : chosen.delete(i); draw(); });
      return el('li', { class: 'file' }, tick, el('span', { class: 'file-text' }, el('span', { class: 'file-name', title: e.name }, e.name), el('span', { class: 'file-note' }, size(e.data.length))));
    }));
  };
  const open = dropZone(root, { title: 'Drop a ZIP', multiple: false, accept: '.zip,application/zip', onFiles: async ([f]) => {
    box.hidden = false; list.replaceChildren(); told.textContent = 'Opening…'; delete told.dataset.error; chosen.clear(); entries = [];
    try {
      const { readZip } = await import('../zip.js');
      entries = await readZip(f); entries.forEach((_, i) => chosen.add(i)); draw();
    } catch (error) { console.warn(error); told.textContent = 'This ZIP could not be opened. It may be damaged or protected by a password.'; told.dataset.error = ''; take.disabled = true; }
  } });
  extract.append(open, box);

  const queue = [], queued = el('ul', { class: 'files' }), progress = job();
  const name = el('input', { class: 'input', type: 'text', value: 'archive' });
  const make = el('button', { class: 'button button-solid', type: 'button', onclick: () => progress.run(make, async ({ step, cancelled }) => {
    const taken = new Set();
    const { zipBlob } = await import('../zip.js');
    const blob = await zipBlob(queue.map(f => ({ name: uniqueName(safePath(pathOf(f)), taken), data: f })), { cancelled, onProgress: (d, t) => step(d, t, `Packing ${size(d)} of ${size(t)}…`) });
    if (!blob) return;
    const file = `${name.value.trim().replace(/[\\/:*?"<>|]/g, '-').replace(/\.zip$/i, '') || 'archive'}.zip`;
    save(blob, file);
    return `Saved ${file}, ${size(blob.size)}.`;
  }, { cancellable: true }) }, 'Make the ZIP');
  const waiting = el('section', { class: 'box', hidden: true }, field('Name of the ZIP', name), queued, el('div', { class: 'row' }, make), progress.node);
  const redraw = () => { waiting.hidden = !queue.length; queued.replaceChildren(...queue.slice(0, 500).map((f, i) => fileRow(f, { onRemove: () => { queue.splice(i, 1); redraw(); } }))); };
  const add = dropZone(root, { title: 'Drop files to pack', folder: true, accept: '', handoff: false, onFiles: more => { queue.push(...more); redraw(); } });
  create.append(add, waiting);
}

export default [
  files('batch-images', 'images', 'Batch image processor', 'Resize, convert and rename a whole set of pictures in one go.', {
    browserOnly: true, accept: 'image/*', manual: true, button: 'Process pictures',
    fields: [file('files', 'Drop pictures', 'image/*,.heic,.avif,.svg', { multiple: true, folder: true }), sel('format', 'Save as', [['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP'], ['keep', 'Same as now']]), num('side', 'Longest side in pixels (optional)', 1920), range('quality', 'Quality (JPG and WebP)', 92, 30, 100, 1), color('matte', 'Colour behind clear areas in JPEG', '#ffffff'), line('name', 'New name (optional)', '', { placeholder: 'holiday' })],
    run: pictures,
  }),
  files('batch-rename', 'pencil-line', 'Batch rename', 'Give many files tidy new names and download them as one ZIP.', {
    fields: [many(), line('pattern', 'New name', '{name}-{n}', { hint: 'Use {name}, {n}, {date}, {size}, {ext}' }), line('find', 'Find in the old name', ''), line('replace', 'Replace with', ''), sel('casing', 'Letters', Object.entries(CASES).map(([k, [n]]) => [k, n])), sel('extension', 'Extension', [['lower', 'small letters'], ['upper', 'CAPITALS'], ['keep', 'As it is']]), num('start', 'Start numbering at', 1), num('pad', 'Digits in numbers', 3)],
    help: 'The files on your computer are not changed. You get renamed copies.',
    run: v => {
      if (!v.pattern.trim()) throw new Error('Type a pattern for the new names.');
      const names = newNames(v.files, v);
      return { table: { head: ['Now', 'Will become'], rows: v.files.map((f, i) => [pathOf(f), names[i]]), name: 'renames.csv' }, files: v.files.map((f, i) => ({ name: names[i], blob: f })), zipName: 'renamed.zip' };
    },
  }),
  files('duplicate-files', 'copy-check', 'Duplicate file finder', 'Find files with exactly the same contents, whatever they are called.', {
    fields: [many('Drop files or a folder')], resultTitle: 'Duplicates',
    run: async (v, ctx) => {
      const bySize = new Map();
      for (const f of v.files) (bySize.get(f.size) || bySize.set(f.size, []).get(f.size)).push(f);
      const suspects = [...bySize].filter(([n, list]) => n > 0 && n <= MAX_HASH && list.length > 1).flatMap(([, list]) => list);
      const bySum = new Map();
      for (const [i, f] of suspects.entries()) {
        await ctx.step(i, suspects.length, `Reading ${i + 1} of ${suspects.length}…`);
        const sum = await digest(f);
        (bySum.get(sum) || bySum.set(sum, []).get(sum)).push(f);
      }
      const groups = [...bySum.values()].filter(g => g.length > 1).sort((a, b) => b[0].size * (b.length - 1) - a[0].size * (a.length - 1));
      const empty = (bySize.get(0) || []).length, huge = v.files.filter(f => f.size > MAX_HASH && bySize.get(f.size).length > 1).length;
      const extra = groups.reduce((n, g) => n + g.length - 1, 0), wasted = groups.reduce((n, g) => n + g[0].size * (g.length - 1), 0);
      return {
        headline: [extra, extra === 1 ? 'extra copy' : 'extra copies'],
        rows: [['Files checked', v.files.length], ['Sets of duplicates', groups.length], ['Space taken by extra copies', size(wasted)], ...(empty ? [['Empty files, not compared', empty]] : []), ...(huge ? [['Too large to compare', huge]] : [])],
        table: groups.length ? { head: ['Set', 'File', 'Size'], rows: groups.flatMap((g, i) => g.map(f => [i + 1, pathOf(f), size(f.size)])), name: 'duplicates.csv' } : undefined,
        after: 'Nothing is deleted. Use the list to tidy up yourself.',
      };
    },
  }),
  files('file-size-analyzer', 'chart-pie', 'File size analyzer', 'See which files and which kinds of file take the most room.', {
    fields: [many('Drop files or a folder'), sel('show', 'Show', [['types', 'By kind of file'], ['largest', 'Largest files'], ['folders', 'By folder']])],
    run: v => {
      const total = v.files.reduce((n, f) => n + f.size, 0), sorted = [...v.files].sort((a, b) => b.size - a.size);
      const grouped = key => [...v.files.reduce((m, f) => { const k = key(f), g = m.get(k) || [0, 0]; g[0]++; g[1] += f.size; return m.set(k, g); }, new Map())].sort((a, b) => b[1][1] - a[1][1]);
      const table = v.show === 'largest' ? { head: ['File', 'Size', 'Share'], rows: sorted.slice(0, 200).map(f => [pathOf(f), size(f.size), percent(f.size, total)]) }
        : { head: [v.show === 'folders' ? 'Folder' : 'Kind', 'Files', 'Size', 'Share'], rows: grouped(v.show === 'folders' ? f => pathOf(f).split('/').slice(0, -1).join('/') || '(top level)' : f => extensionOf(f.name) ? `.${extensionOf(f.name)}` : 'no extension').map(([k, [n, s]]) => [k, n, size(s), percent(s, total)]) };
      return { headline: [size(total), `in ${plural(v.files.length, 'file')}`], rows: [['Average file', size(Math.round(total / v.files.length))], ['Middle file', size(sorted[Math.floor(sorted.length / 2)].size)], ['Largest', `${sorted[0].name} (${size(sorted[0].size)})`]], table: { ...table, name: 'sizes.csv' } };
    },
  }),
  files('folder-inspector', 'folder-search', 'Folder inspector', 'Map out a folder: its shape, its contents and the odd things in it.', {
    fields: [many('Drop a folder')], help: 'Browsers do not hand over empty folders, and some refuse to open Desktop, Documents or Downloads themselves. Pick a folder inside them.',
    run: v => {
      const paths = v.files.map(pathOf), tree = {}, folders = new Set();
      for (const f of v.files) {
        const parts = pathOf(f).split('/'); let node = tree;
        parts.slice(0, -1).forEach((p, i) => { folders.add(parts.slice(0, i + 1).join('/')); node = typeof node[p] === 'object' ? node[p] : (node[p] = {}); });
        node[parts.at(-1)] = size(f.size);
      }
      const hidden = paths.filter(p => p.split('/').some(s => s.startsWith('.'))).length;
      const newest = v.files.reduce((a, b) => b.lastModified > a.lastModified ? b : a), oldest = v.files.reduce((a, b) => b.lastModified < a.lastModified ? b : a);
      return {
        rows: [['Files', v.files.length], ['Folders', folders.size], ['Total size', size(v.files.reduce((n, f) => n + f.size, 0))], ['Deepest level', Math.max(...paths.map(p => p.split('/').length - 1))], ['Empty files', v.files.filter(f => !f.size).length], ['Hidden files', hidden], ['Longest path', `${Math.max(...paths.map(p => p.length))} characters`], ['Newest', `${newest.name} (${day(newest.lastModified)})`], ['Oldest', `${oldest.name} (${day(oldest.lastModified)})`]],
        tree, text: [...paths].sort().join('\n'), name: 'file-list.txt',
      };
    },
  }),
  files('file-inspector', 'file-search', 'File inspector', 'Everything that can be told about a file without opening it in another program.', {
    fields: [one()],
    run: async v => {
      const f = v.files, what = await identify(f), head = new Uint8Array(await f.slice(0, 256).arrayBuffer());
      const rows = [['Name', f.name], ['Size', `${size(f.size)} (${f.size.toLocaleString('en-US')} bytes)`], ['Contents are', what.kind], ['Media type', what.mime || 'unknown'], ['Name matches contents', what.match === 'No' ? `No: usually .${what.expected[0]}` : what.match], ['Last changed', new Date(f.lastModified).toLocaleString()]];
      if (f.size <= MAX_HASH) rows.push(['SHA-256', await digest(f)]);
      if (what.mime.startsWith('text/') || /json|xml|svg|pem/.test(what.mime)) {
        if (f.size <= 20e6) { const t = await f.text(); rows.push(['Lines', t ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0], ['Words', (t.match(/\S+/g) || []).length], ['Line endings', t.includes('\r\n') ? 'Windows (CRLF)' : t.includes('\n') ? 'Unix and Mac (LF)' : 'None'], ['Byte order mark', head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 'Yes' : 'No']); }
      }
      if (what.mime.startsWith('image/') && typeof createImageBitmap === 'function') try { const b = await createImageBitmap(f); rows.push(['Picture size', `${b.width} × ${b.height} px`]); b.close(); } catch {}
      return { rows, text: hexDump(head), name: `${f.name}.head.txt`, after: 'The box shows the first 256 bytes.' };
    },
  }),
  files('file-type-detector', 'file-question', 'File type detector', 'Find out what files really are, even when their names are wrong.', {
    fields: [many()],
    run: async (v, ctx) => {
      const rows = [];
      let wrong = 0;
      for (const [i, f] of v.files.slice(0, 2000).entries()) {
        if (i % 25 === 0) await ctx.step(i, v.files.length, 'Reading…');
        const w = await identify(f);
        if (w.match === 'No') wrong++;
        rows.push([pathOf(f), w.kind, w.mime, w.match === 'No' ? `No: usually .${w.expected[0]}` : w.match]);
      }
      return { headline: [wrong, wrong === 1 ? 'file has a misleading name' : 'files have misleading names'], table: { head: ['File', 'Contents are', 'Media type', 'Name matches'], rows, name: 'file-types.csv' } };
    },
  }),
  files('file-compare', 'file-diff', 'File compare', 'Check whether two files are identical, and see where they differ.', {
    fields: [file('a', 'First file', ''), file('b', 'Second file', '')],
    run: async v => {
      const { a, b } = v;
      if (Math.max(a.size, b.size) > 500e6) throw new Error('Files over 500 MB are too large to compare here.');
      const x = new Uint8Array(await a.arrayBuffer()), y = new Uint8Array(await b.arrayBuffer());
      let first = -1, different = Math.abs(x.length - y.length);
      for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) { if (first < 0) first = i; different++; }
      if (first < 0 && x.length !== y.length) first = Math.min(x.length, y.length);
      const same = first < 0;
      const out = { headline: [same ? 'Identical' : 'Different', same ? 'every byte matches' : `first difference at byte ${first.toLocaleString('en-US')}`], rows: [[a.name, size(a.size)], [b.name, size(b.size)], ...(same ? [] : [['Bytes that differ, position by position', different.toLocaleString('en-US')]]), ['SHA-256 of the first', await digest(a)], ['SHA-256 of the second', await digest(b)]] };
      if (!same && x.length + y.length < 2e6 && isText(x) && isText(y)) {
        try { const d = lineDiff(new TextDecoder().decode(x), new TextDecoder().decode(y)); out.text = d.text; out.name = d.name; out.after = `As text: ${d.added} lines added, ${d.removed} removed.`; }
        catch (error) { out.after = error.message; }
      } else if (!same) { const from = Math.max(0, first - first % 16 - 16); out.text = `First file\n${hexDump(x.subarray(from, from + 64), from)}\n\nSecond file\n${hexDump(y.subarray(from, from + 64), from)}`; out.name = 'difference.txt'; }
      return out;
    },
  }),
  files('hex-viewer', 'binary', 'Hex viewer', 'Read any file byte by byte, and search inside it.', {
    fields: [one(), line('offset', 'Start at byte', '0', { hint: 'Decimal, or hex such as 0x1F0' }), sel('length', 'Show', [[512, '512 bytes'], [4096, '4 KB'], [16384, '16 KB'], [65536, '64 KB']], 4096), sel('width', 'Bytes per line', [[16, '16'], [8, '8']]), line('find', 'Find (optional)', ''), sel('as', 'Find as', [['text', 'Text'], ['hex', 'Hex bytes']])], stack: true,
    run: async v => {
      const f = v.files, rows = [['Size', `${f.size.toLocaleString('en-US')} bytes`]];
      let offset = Number(v.offset.trim() || 0);
      if (!Number.isInteger(offset) || offset < 0) throw new Error('The starting byte has to be a whole number.');
      if (offset && offset >= f.size) throw new Error('The file ends before that byte.');
      if (v.find) {
        const needle = v.as === 'hex' ? unhex(v.find) : utf8(v.find);
        if (!needle.length) throw new Error('There is nothing to look for.');
        const hit = await findBytes(f, needle, offset);
        if (hit < 0) rows.push(['Search', 'Not found from that byte onwards']);
        else { rows.push(['Found at byte', `${hit} (0x${hit.toString(16)})`]); offset = hit - hit % Number(v.width); }
      }
      const bytes = new Uint8Array(await f.slice(offset, offset + Number(v.length)).arrayBuffer());
      rows.push(['Showing', bytes.length ? `bytes ${offset.toLocaleString('en-US')} to ${(offset + bytes.length - 1).toLocaleString('en-US')}` : 'nothing: the file is empty']);
      return { rows, text: hexDump(bytes, offset, Number(v.width)), name: `${f.name}.hex.txt` };
    },
  }),
  files('zip-tool', 'folder-archive', 'ZIP tool', 'Open a ZIP and take what you need, or pack files into a new one.', { mount: zipTool }),
];
