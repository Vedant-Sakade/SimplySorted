// Shared steps of the picture tools: open, draw, change, save. Only used inside the browser.
import { tool, sel, file, range } from './f.js';
import { baseName, uniqueName, size } from '../ui.js';

export const IMG = 'image/*,.heic,.heif,.avif,.svg';
const MAX_AREA = 40e6;
const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export const image = (id, icon, name, desc, more) => tool(id, 'images', icon, name, desc, { browserOnly: true, accept: IMG, ...more });
export const pictures = (label = 'Drop pictures') => file('files', label, IMG, { multiple: true });
export const picture = (label = 'Drop a picture', id = 'files') => file(id, label, IMG);
export const saveAs = (value = 'png', keep = false) => sel('format', 'Save as', [...(keep ? [['keep', 'Same as now']] : []), ['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], value);
export const list = v => Array.isArray(v) ? v : [v];

export async function open(f) {
  const { loadImage } = await import('../imaging.js');
  try { return await loadImage(f); }
  catch { throw new Error(/\.(heic|heif)$/i.test(f.name) ? `${f.name}: HEIC photos open only in Safari.` : `${f.name} could not be opened as a picture.`); }
}
export const canvasOf = (w, h) => {
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  if (c.width > 16384 || c.height > 16384 || c.width * c.height > 120e6) throw new Error(`${c.width} × ${c.height} pixels is too large for a browser. Use fewer or smaller pictures.`);
  return c;
};
export const brush = canvas => {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This picture is too large for the browser.');
  g.imageSmoothingQuality = 'high';
  return g;
};
// The picture on a canvas, scaled down if it is bigger than can be worked on comfortably.
export function flatten(bitmap, { max = MAX_AREA, background = null } = {}) {
  const k = Math.min(1, Math.sqrt(max / (bitmap.width * bitmap.height)));
  const canvas = canvasOf(bitmap.width * k, bitmap.height * k), g = brush(canvas);
  if (background) { g.fillStyle = background; g.fillRect(0, 0, canvas.width, canvas.height); }
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export const pixels = canvas => brush(canvas).getImageData(0, 0, canvas.width, canvas.height);
export function paint(canvas, img) {
  const data = img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height);
  if (canvas.width !== img.width || canvas.height !== img.height) { canvas.width = img.width; canvas.height = img.height; }
  brush(canvas).putImageData(data, 0, 0);
  return canvas;
}
export const fromPixels = img => paint(canvasOf(img.width, img.height), img);

// The zoom that stops a picture tilted by this angle from showing empty corners.
export const coverZoom = (w, h, degrees) => { const a = Math.abs(degrees) * Math.PI / 180; return Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w); };
export function straighten(source, degrees) {
  if (!degrees) return source;
  const { width: w, height: h } = source, out = canvasOf(w, h), g = brush(out), z = coverZoom(w, h, degrees);
  g.translate(w / 2, h / 2); g.rotate(degrees * Math.PI / 180); g.drawImage(source, -w * z / 2, -h * z / 2, w * z, h * z);
  return out;
}

export async function blobOf(canvas, format = 'png', quality = 92, matte = '#ffffff') {
  const type = TYPES[format];
  let source = canvas;
  if (type === 'image/jpeg') {
    // JPEG has no transparency; clear areas get the matte colour rather than turning black.
    source = canvasOf(canvas.width, canvas.height);
    const g = brush(source); g.fillStyle = matte; g.fillRect(0, 0, source.width, source.height); g.drawImage(canvas, 0, 0);
  }
  const blob = await new Promise(res => source.toBlob(res, type, quality / 100));
  if (!blob) throw new Error('This picture is too large for the browser.');
  if (blob.type !== type) throw new Error(`This browser cannot save ${format.toUpperCase()} pictures. Choose PNG or JPG.`);
  return blob;
}
export const formatOf = (f, chosen) => chosen !== 'keep' ? chosen : f.type === 'image/jpeg' ? 'jpg' : f.type === 'image/webp' ? 'webp' : 'png';

// One result shape for one or many pictures: a preview of the first, then the downloads.
export function delivered(made, { zip = 'pictures.zip', rows, note, after } = {}) {
  const first = made[0];
  const base = { rows, note, after, media: { blob: first.blob, name: first.name, kind: 'image' } };
  return made.length === 1 ? base : { ...base, files: made, zipName: zip };
}

// Runs one change over every picture. work(canvas, bitmap) returns the canvas to save.
export async function each(v, ctx, work, { suffix = '', format, quality = 92, zip, rows, note } = {}) {
  const files = list(v.files), made = [], taken = new Set(), failed = [];
  for (const [i, f] of files.entries()) {
    if (files.length > 1) await ctx.step(i, files.length, `Working on ${i + 1} of ${files.length}…`);
    try {
      const bitmap = await open(f);
      const start = flatten(bitmap);
      const canvas = await work(start, bitmap, i, f);
      const as = formatOf(f, format ?? v.format ?? 'png');
      const blob = await blobOf(canvas, as, v.quality ? Number(v.quality) : quality, v.matte);
      made.push({ name: uniqueName(`${baseName(f.name)}${suffix ? `-${suffix}` : ''}.${as}`, taken), blob, note: `${canvas.width} × ${canvas.height}, ${size(blob.size)}` });
      bitmap.close?.();
      start.width = start.height = 0;
    } catch (error) {
      if (files.length === 1) throw error;
      console.warn(error); failed.push(f.name);
    }
  }
  if (!made.length) throw new Error('None of these pictures could be processed.');
  return delivered(made, {
    zip,
    rows: rows ?? (made.length === 1 ? [['Size', made[0].note]] : [['Pictures', made.length]]),
    note: failed.length ? `Could not process: ${failed.join(', ')}` : note,
  });
}

// A change made directly to the pixels.
export const filtered = (id, icon, name, desc, suffix, fields, change, more = {}) => image(id, icon, name, desc, {
  // `strength` adds a slider that mixes the result back with the original.
  fields: [pictures(), ...fields, ...(more.strength ? [range('strength', 'Strength, %', 100, 0, 100)] : []), saveAs()],
  run: (v, ctx) => each(v, ctx, canvas => {
    const img = pixels(canvas), before = more.strength && v.strength < 100 ? img.data.slice() : null;
    const out = change(img, v) || img;
    if (before) for (let i = 0; i < before.length; i++) out.data[i] = before[i] + (out.data[i] - before[i]) * v.strength / 100;
    return paint(canvas, out);
  }, { suffix }),
  ...more,
});
