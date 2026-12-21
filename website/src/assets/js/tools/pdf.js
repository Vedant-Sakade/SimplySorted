// All PDF jobs. The original file is never changed; every result is a new download.
import { el, size, baseName, dropZone, segmented, field, fileRow, job, save, uniqueName } from '../ui.js';
import { pdfLib, openForViewing, openForEditing, renderPage, parseRanges, formatRanges } from '../pdfkit.js';
import { loadImage, render, encode } from '../imaging.js';
import { zipBlob } from '../zip.js';

const root = document.querySelector('.tool');
const mode = root.dataset.mode;
const progress = job();
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

if (mode === 'merge' || mode === 'from-images') collection();
else single();

/* several files in a chosen order */
function collection() {
  const images = mode === 'from-images';
  const items = [];
  const list = el('ul', { class: 'files' });
  let pageSize = 'fit', chosen = false;
  const slider = (id, label, min, max, value) => {
    const node = el('input', { type: 'range', min, max, value, 'data-id': id }), shown = el('output', {}, String(value));
    node.addEventListener('input', () => { shown.textContent = node.value; if (id === 'margin') chosen = true; progress.clear(); });
    return { node, shown, field: el('label', { class: 'field' }, el('span', {}, label), el('span', { class: 'range' }, node, shown)) };
  };
  // Until it is moved, the margin follows the page size: none when the page is the picture itself.
  const margins = slider('margin', 'Margin, points', 0, 100, 0), quality = slider('quality', 'Picture quality, %', 40, 100, 92);
  const go = el('button', { class: 'button button-solid', type: 'button', disabled: true, onclick: run }, images ? 'Make the PDF' : 'Merge');
  const clear = el('button', { class: 'button', type: 'button', onclick: () => { items.length = 0; progress.clear(); zone.reset(); draw(); } }, 'Clear all');
  const zone = dropZone(root, { title: images ? 'Drop pictures' : 'Drop PDFs', onFiles: files => { items.push(...files); progress.clear(); draw(); } });
  const box = el('section', { class: 'box', hidden: true }, el('h2', {}, 'Order'), list,
    images ? segmented('Page size', [['fit', 'Same as picture'], ['a4', 'A4'], ['letter', 'Letter']], 'fit', v => { pageSize = v; if (!chosen) margins.shown.textContent = margins.node.value = v === 'fit' ? 0 : 24; }) : null,
    images ? el('div', { class: 'options' }, margins.field, quality.field) : null,
    el('div', { class: 'row' }, go, clear), progress.node);
  root.append(zone, box);

  const move = (i, by) => { const [f] = items.splice(i, 1); items.splice(i + by, 0, f); progress.clear(); draw(); };
  const arrow = (label, symbol, disabled, onclick) => el('button', { class: 'icon-button icon-button-small', type: 'button', 'aria-label': label, disabled, onclick }, symbol);
  function draw() {
    box.hidden = !items.length;
    go.disabled = items.length < (images ? 1 : 2);
    list.replaceChildren(...items.map((f, i) => fileRow(f, {
      extra: [arrow(`Move ${f.name} up`, '↑', i === 0, () => move(i, -1)), arrow(`Move ${f.name} down`, '↓', i === items.length - 1, () => move(i, 1))],
      onRemove: () => { if (progress.running) return; items.splice(i, 1); if (!items.length) zone.reset(); progress.clear(); draw(); },
    })));
  }

  async function run() {
    await progress.run(go, async ({ step, cancelled }) => {
      const { PDFDocument } = await pdfLib();
      const out = await PDFDocument.create();
      for (const [i, file] of items.entries()) {
        if (cancelled()) return;
        await step(i, items.length, `Adding ${i + 1} of ${items.length}…`);
        if (!images) {
          let source;
          try { source = await openForEditing(file); } catch (error) { throw new Error(`${file.name}: ${error.message}`); }
          (await out.copyPages(source, source.getPageIndices())).forEach(p => out.addPage(p));
          continue;
        }
        // JPEGs go in as they are unless they need turning; everything else is redrawn.
        const bitmap = await loadImage(file);
        const canvas = render(bitmap, bitmap.width, bitmap.height, { background: '#fff' });
        bitmap.close?.();
        const png = file.type === 'image/png';
        const blob = await encode(canvas, png ? 'image/png' : 'image/jpeg', quality.node.value / 100);
        const picture = await out[png ? 'embedPng' : 'embedJpg'](await blob.arrayBuffer());
        const margin = Number(margins.node.value);
        const [w, h] = pageSize === 'fit' ? [canvas.width * 0.75 + margin * 2, canvas.height * 0.75 + margin * 2] : (() => { const s = pageSize === 'a4' ? [595.28, 841.89] : [612, 792]; return canvas.width > canvas.height ? [s[1], s[0]] : s; })();
        const scale = Math.min((w - margin * 2) / picture.width, (h - margin * 2) / picture.height);
        out.addPage([w, h]).drawImage(picture, { x: (w - picture.width * scale) / 2, y: (h - picture.height * scale) / 2, width: picture.width * scale, height: picture.height * scale });
      }
      await step(items.length, items.length, 'Saving…');
      const blob = pdfBlob(await out.save());
      save(blob, images ? 'pictures.pdf' : 'merged.pdf');
      return `Saved a ${out.getPageCount()}-page PDF, ${size(blob.size)}.`;
    }, { cancellable: true });
  }
}

/* one file */
function single() {
  const picks = mode === 'delete' || mode === 'extract' || mode === 'rotate';
  let file = null, doc = null, generation = 0;
  const selected = new Set();
  const info = el('ul', { class: 'files' });
  const pages = el('ul', { class: 'pages' });
  const ranges = el('input', { class: 'input', type: 'text', placeholder: 'for example 1-3, 7', 'aria-label': 'Pages', oninput: () => {
    const parsed = parseRanges(ranges.value, doc.numPages);
    if (!parsed) return progress.say(`Use page numbers from 1 to ${doc.numPages}, like 1-3, 7.`, true);
    progress.clear(); selected.clear(); parsed.forEach(p => selected.add(p)); paint();
  } });
  const options = { turn: 90, split: 'each', every: 2, dpi: 130, quality: 70, format: 'image/jpeg' };
  const every = el('input', { class: 'input', type: 'number', min: 1, value: 2, 'aria-label': 'Pages in each part', oninput: e => options.every = Math.max(1, +e.target.value || 1) });
  const everyField = field('Pages in each part', every); everyField.hidden = true;
  const output = el('textarea', { class: 'input', readonly: true, hidden: true, 'aria-label': 'Text found in the PDF' });
  const copy = el('button', { class: 'button', type: 'button', hidden: true, onclick: async () => { await navigator.clipboard.writeText(output.value); progress.say('Copied.'); } }, 'Copy');
  const download = el('button', { class: 'button', type: 'button', hidden: true, onclick: () => save(new Blob([output.value], { type: 'text/plain' }), `${baseName(file.name)}.txt`) }, 'Save as .txt');

  const labels = { split: 'Split', delete: 'Delete chosen pages', extract: 'Extract chosen pages', rotate: 'Rotate', compress: 'Compress', 'to-images': 'Save pages as pictures', 'to-text': 'Get the text' };
  const go = el('button', { class: 'button button-solid', type: 'button', disabled: true, onclick: run }, labels[mode]);

  const controls = [];
  if (picks) controls.push(field(mode === 'rotate' ? 'Pages to turn (empty means all)' : 'Pages', ranges, 'Click the pages below, or type them.'));
  if (mode === 'rotate') controls.push(segmented('Turn', [[90, 'Right'], [180, 'Half'], [270, 'Left']], 90, v => options.turn = +v));
  if (mode === 'split') controls.push(segmented('Split into', [['each', 'Single pages'], ['every', 'Equal parts']], 'each', v => { options.split = v; everyField.hidden = v !== 'every'; }), everyField);
  if (mode === 'compress') controls.push(
    segmented('Sharpness', [[96, 'Smaller'], [130, 'Balanced'], [180, 'Sharper']], 130, v => options.dpi = +v),
    el('p', { class: 'notice' }, 'This turns every page into a picture. Text can no longer be selected or searched. It helps scanned PDFs most. A file is saved only if it is really smaller.'));
  if (mode === 'to-images') controls.push(segmented('Format', [['image/jpeg', 'JPEG'], ['image/png', 'PNG']], 'image/jpeg', v => options.format = v), segmented('Detail', [[96, 'Screen'], [150, 'Good'], [300, 'Print']], 150, v => options.dpi = +v));

  const zone = dropZone(root, { title: 'Drop a PDF', multiple: false, onFiles: ([f]) => open(f) });
  const box = el('section', { class: 'box', hidden: true }, info, ...controls, el('div', { class: 'row' }, go, copy, download), progress.node, output);
  const sheet = el('section', { class: 'box', hidden: true }, el('h2', {}, 'Pages'), pages);
  root.append(zone, box, sheet);

  const reset = () => { clear(); zone.reset(); };
  function clear() { generation++; doc?.destroy(); doc = file = null; selected.clear(); ranges.value = ''; pages.replaceChildren(); output.hidden = copy.hidden = download.hidden = true; box.hidden = sheet.hidden = true; progress.clear(); }

  async function open(f) {
    clear();
    const mine = ++generation;
    file = f; box.hidden = false; go.disabled = true;
    const row = fileRow(f, { note: 'Opening…', onRemove: () => { if (!progress.running) reset(); } });
    info.replaceChildren(row);
    try { doc = await openForViewing(f); }
    catch (error) { row.note(error.name === 'PasswordException' ? 'This PDF is password protected, so it cannot be opened here.' : 'This does not look like a readable PDF.', true); return; }
    if (mine !== generation) return;
    row.note(`${plural(doc.numPages, 'page')}, ${size(f.size)}`);
    paint();
    if (!picks) return;
    sheet.hidden = false;
    const tiles = Array.from({ length: doc.numPages }, (_, i) => {
      const n = i + 1;
      const tile = el('button', { class: 'page-tile', type: 'button', 'aria-pressed': 'false', 'data-page': n, onclick: () => { selected.has(n) ? selected.delete(n) : selected.add(n); ranges.value = formatRanges(selected); progress.clear(); paint(); } }, el('span', {}, `Page ${n}`));
      pages.append(el('li', {}, tile));
      return tile;
    });
    // Thumbnails are drawn only as they come into view.
    const seen = new IntersectionObserver(async entries => {
      for (const e of entries.filter(e => e.isIntersecting)) {
        seen.unobserve(e.target);
        if (mine !== generation) return;
        try { const page = await doc.getPage(+e.target.dataset.page); const w = page.getViewport({ scale: 1 }).width; e.target.prepend(await renderPage(doc, +e.target.dataset.page, 110 / w)); } catch {}
      }
    }, { rootMargin: '300px' });
    tiles.forEach(t => seen.observe(t));
  }

  function paint() {
    pages.querySelectorAll('.page-tile').forEach(t => t.setAttribute('aria-pressed', String(selected.has(+t.dataset.page))));
    if (!doc) return;
    if (mode === 'delete') go.disabled = !selected.size || selected.size >= doc.numPages;
    else if (mode === 'extract') go.disabled = !selected.size;
    else go.disabled = false;
    if (mode === 'delete' && selected.size >= doc.numPages) progress.say('At least one page has to stay.', true);
  }

  async function run() {
    const name = baseName(file.name);
    await progress.run(go, async ({ step, cancelled }) => {
      const count = doc.numPages;
      if (mode === 'to-text') {
        const parts = [];
        for (let n = 1; n <= count; n++) {
          if (cancelled()) return;
          await step(n - 1, count, `Reading page ${n} of ${count}…`);
          const content = await (await doc.getPage(n)).getTextContent();
          parts.push(content.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('').trim());
        }
        const text = parts.filter(Boolean).join('\n\n');
        if (!text) throw new Error('no selectable text in this PDF. If it is a scan, save the pages as pictures and use “Read text from an image”');
        output.value = text; output.hidden = copy.hidden = download.hidden = false;
        return `Found ${text.length.toLocaleString()} characters.`;
      }
      if (mode === 'to-images' || mode === 'compress') {
        const { PDFDocument } = await pdfLib();
        const out = mode === 'compress' ? await PDFDocument.create() : null;
        const files = [];
        for (let n = 1; n <= count; n++) {
          if (cancelled()) return;
          await step(n - 1, count, `Page ${n} of ${count}…`);
          const base = (await doc.getPage(n)).getViewport({ scale: 1 });
          const scale = Math.min(options.dpi / 72, 8000 / Math.max(base.width, base.height));
          const canvas = await renderPage(doc, n, scale);
          const type = mode === 'compress' ? 'image/jpeg' : options.format;
          const blob = await encode(canvas, type, mode === 'compress' ? options.quality / 100 : 0.92);
          canvas.width = canvas.height = 0;
          if (out) {
            const picture = await out.embedJpg(await blob.arrayBuffer());
            out.addPage([base.width, base.height]).drawImage(picture, { x: 0, y: 0, width: base.width, height: base.height });
          } else files.push({ name: `${name}-page-${String(n).padStart(String(count).length, '0')}.${type === 'image/png' ? 'png' : 'jpg'}`, data: blob });
        }
        await step(count, count, 'Saving…');
        if (out) {
          const blob = pdfBlob(await out.save());
          if (blob.size >= file.size * 0.97) return `Already compact: the result would be ${size(blob.size)} against ${size(file.size)}, so nothing was saved.`;
          save(blob, `${name}-compressed.pdf`);
          return `Saved: ${size(file.size)} → ${size(blob.size)} (${Math.round((1 - blob.size / file.size) * 100)}% smaller).`;
        }
        if (files.length === 1) save(files[0].data, files[0].name); else save(await zipBlob(files), `${name}-pages.zip`);
        return `Saved ${plural(files.length, 'picture')}.`;
      }
      const { PDFDocument, degrees } = await pdfLib();
      const source = await openForEditing(file);
      if (mode === 'rotate') {
        const targets = selected.size ? [...selected] : source.getPageIndices().map(i => i + 1);
        for (const n of targets) { const page = source.getPage(n - 1); page.setRotation(degrees((page.getRotation().angle + options.turn) % 360)); }
        save(pdfBlob(await source.save()), `${name}-rotated.pdf`);
        return `Turned ${plural(targets.length, 'page')}.`;
      }
      const copyPages = async numbers => { const out = await PDFDocument.create(); (await out.copyPages(source, numbers.map(n => n - 1))).forEach(p => out.addPage(p)); return pdfBlob(await out.save()); };
      const all = source.getPageIndices().map(i => i + 1);
      if (mode === 'split') {
        const per = options.split === 'each' ? 1 : options.every;
        if (per >= count) throw new Error(`each part needs fewer than ${count} pages`);
        const files = [], taken = new Set();
        for (let start = 0; start < count; start += per) {
          if (cancelled()) return;
          await step(start, count, `Part ${files.length + 1}…`);
          const group = all.slice(start, start + per);
          files.push({ name: uniqueName(`${name}-${group.length > 1 ? `pages-${group[0]}-${group.at(-1)}` : `page-${group[0]}`}.pdf`, taken), data: await copyPages(group) });
        }
        save(await zipBlob(files), `${name}-split.zip`);
        return `Saved ${plural(files.length, 'PDF')} in one ZIP.`;
      }
      const keep = mode === 'delete' ? all.filter(n => !selected.has(n)) : all.filter(n => selected.has(n));
      save(await copyPages(keep), `${name}-${mode === 'delete' ? 'trimmed' : 'extracted'}.pdf`);
      return `Saved a ${keep.length}-page PDF.`;
    }, { cancellable: ['split', 'compress', 'to-images', 'to-text'].includes(mode) });
    paint();
  }
}
