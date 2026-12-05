// Shows what is written inside a picture.
import { el, size, dropZone, fileRow } from '../ui.js';
import { loadImage } from '../imaging.js';

const root = document.querySelector('.tool');
const work = el('div', { class: 'work', hidden: true });
let url = null;

const zone = dropZone(root, { title: 'Drop a photo', multiple: false, onFiles: ([f]) => show(f) });
root.append(zone, work);

const text = v => v instanceof Date ? v.toLocaleString() : Array.isArray(v) ? v.join(', ') : ArrayBuffer.isView(v) ? `${v.length} bytes` : typeof v === 'object' ? JSON.stringify(v) : String(v);
const table = rows => el('table', { class: 'table' }, el('tbody', {}, ...rows.map(([k, v]) => el('tr', {}, el('th', { scope: 'row' }, k), el('td', {}, v)))));

async function show(file) {
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  const basics = [['Name', file.name], ['Type', file.type || 'unknown'], ['File size', size(file.size)]];
  try { const b = await loadImage(file); basics.push(['Dimensions', `${b.width} × ${b.height} px`]); b.close?.(); } catch {}
  let tags = null, gps = null;
  try {
    const { default: exifr } = await import('../../vendor/exifr.js');
    tags = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, mergeOutput: true });
    gps = await exifr.gps(file).catch(() => null);
  } catch (error) { console.error(error); }
  const rows = Object.entries(tags || {}).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, text(v).slice(0, 300)]);
  work.hidden = false;
  work.replaceChildren(
    el('section', { class: 'box' }, el('h2', {}, 'Picture'), el('img', { class: 'preview', src: url, alt: 'The chosen picture' }),
      el('ul', { class: 'files' }, fileRow(file, { onRemove: () => { work.hidden = true; zone.reset(); } })), table(basics)),
    el('section', { class: 'box' }, el('h2', {}, 'Stored inside'),
      gps?.latitude != null ? el('p', { class: 'notice' }, `This picture records where it was taken: ${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}.`) : null,
      rows.length ? table(rows) : el('p', {}, 'No hidden details found.'),
      rows.length ? el('p', {}, el('a', { class: 'button button-solid', href: '/tools/remove-metadata/' }, 'Remove these details')) : null));
}
