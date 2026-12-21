// Arithmetic on pixels. Every function takes { data, width, height } with RGBA bytes and changes it
// in place unless it says otherwise. No page access, so all of it can be tested.
import { linear, gamma as toGamma } from './color.js';

const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;
const lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
export const blank = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
export const copy = img => ({ width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) });
const each = (img, fn) => { const d = img.data; for (let i = 0; i < d.length; i += 4) fn(d, i); return img; };
const table = fn => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = fn(i); return t; };
const through = (img, t) => each(img, (d, i) => { d[i] = t[d[i]]; d[i + 1] = t[d[i + 1]]; d[i + 2] = t[d[i + 2]]; });
const seeded = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export const grayscale = (img, amount = 1) => each(img, (d, i) => { const y = lum(d[i], d[i + 1], d[i + 2]); for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (y - d[i + c]) * amount; });
export const sepia = (img, amount = 1) => each(img, (d, i) => {
  const r = d[i], g = d[i + 1], b = d[i + 2];
  d[i] = r + (clamp(.393 * r + .769 * g + .189 * b) - r) * amount;
  d[i + 1] = g + (clamp(.349 * r + .686 * g + .168 * b) - g) * amount;
  d[i + 2] = b + (clamp(.272 * r + .534 * g + .131 * b) - b) * amount;
});
export const invert = (img, amount = 1) => through(img, table(v => v + (255 - 2 * v) * amount));
export const solarize = (img, level = 128) => through(img, table(v => v < level ? v : 255 - v));
export const posterize = (img, levels = 4) => through(img, table(v => Math.round(v / 255 * (levels - 1)) * 255 / (levels - 1)));
export const gamma = (img, g = 1) => through(img, table(v => 255 * (v / 255) ** (1 / g)));
export const duotone = (img, dark, light) => each(img, (d, i) => { const t = lum(d[i], d[i + 1], d[i + 2]) / 255; d[i] = dark.r + (light.r - dark.r) * t; d[i + 1] = dark.g + (light.g - dark.g) * t; d[i + 2] = dark.b + (light.b - dark.b) * t; });
export const colorize = (img, tint, strength = 1) => {
  // The tint keeps the picture's light and dark: black stays black and white stays white.
  const mid = Math.min(.98, Math.max(.02, lum(tint.r, tint.g, tint.b) / 255));
  return each(img, (d, i) => {
    const y = lum(d[i], d[i + 1], d[i + 2]) / 255;
    for (const [c, t] of [tint.r, tint.g, tint.b].entries()) { const v = y < mid ? t * y / mid : t + (255 - t) * (y - mid) / (1 - mid); d[i + c] = d[i + c] + (v - d[i + c]) * strength; }
  });
};

export function otsu(img) {
  const h = new Array(256).fill(0); let total = 0, sum = 0;
  each(img, (d, i) => { if (d[i + 3] < 8) return; const y = Math.round(lum(d[i], d[i + 1], d[i + 2])); h[y]++; total++; sum += y; });
  let back = 0, backSum = 0, best = 0, first = 127, last = 127;
  for (let t = 0; t < 256; t++) {
    back += h[t]; backSum += t * h[t];
    if (!back) continue;
    const front = total - back; if (!front) break;
    const score = back * front * (backSum / back - (sum - backSum) / front) ** 2;
    if (score > best) { best = score; first = last = t; } else if (score === best) last = t;
  }
  return Math.floor((first + last) / 2) + 1;
}
export const threshold = (img, level = 128) => each(img, (d, i) => { d[i] = d[i + 1] = d[i + 2] = lum(d[i], d[i + 1], d[i + 2]) >= level ? 255 : 0; });

const grays = img => { const g = new Float32Array(img.width * img.height); for (let i = 0; i < g.length; i++) g[i] = lum(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]); return g; };
const around = (g, w, h) => (x, y) => g[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + (x < 0 ? 0 : x >= w ? w - 1 : x)];

export function emboss(img, strength = 1, angle = 135) {
  const { width: w, height: h, data: d } = img, at = around(grays(img), w, h);
  const dx = Math.round(Math.cos(angle * Math.PI / 180)), dy = Math.round(-Math.sin(angle * Math.PI / 180));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 128 + (at(x + dx, y + dy) - at(x - dx, y - dy)) * strength; }
  return img;
}
export function edges(img, strength = 1, dark = false) {
  const { width: w, height: h, data: d } = img, a = around(grays(img), w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = a(x + 1, y - 1) + 2 * a(x + 1, y) + a(x + 1, y + 1) - a(x - 1, y - 1) - 2 * a(x - 1, y) - a(x - 1, y + 1);
    const gy = a(x - 1, y + 1) + 2 * a(x, y + 1) + a(x + 1, y + 1) - a(x - 1, y - 1) - 2 * a(x, y - 1) - a(x + 1, y - 1);
    const v = clamp(Math.hypot(gx, gy) * strength), i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = dark ? 255 - v : v;
  }
  return img;
}

// Three box blurs in a row look very like a Gaussian blur and cost the same at any radius.
export function blur(img, radius) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return img;
  const { width: w, height: h, data: d } = img;
  // Colour is weighted by opacity so clear pixels do not smear dark edges.
  let from = new Float32Array(d.length), to = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; from[i] = d[i] * a; from[i + 1] = d[i + 1] * a; from[i + 2] = d[i + 2] * a; from[i + 3] = d[i + 3]; }
  const pass = (lines, length, stride, step) => {
    for (let l = 0; l < lines; l++) for (let c = 0; c < 4; c++) {
      const base = l * stride + c, get = k => from[base + (k < 0 ? 0 : k >= length ? length - 1 : k) * step];
      let sum = 0; for (let k = -r; k <= r; k++) sum += get(k);
      for (let k = 0; k < length; k++) { to[base + k * step] = sum / (2 * r + 1); sum += get(k + r + 1) - get(k - r); }
    }
    [from, to] = [to, from];
  };
  for (let n = 0; n < 3; n++) { pass(h, w, w * 4, 4); pass(w, h, 4, w * 4); }
  for (let i = 0; i < d.length; i += 4) { const a = from[i + 3] / 255; d[i + 3] = from[i + 3]; for (let c = 0; c < 3; c++) d[i + c] = a ? from[i + c] / a : 0; }
  return img;
}
export function sharpen(img, amount = 1, radius = 1) {
  const soft = blur(copy(img), radius).data, d = img.data;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - soft[i + c]) * amount;
  return img;
}
export function sketch(img, softness = 8) {
  grayscale(img);
  const negative = blur(invert(copy(img)), softness).data, d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = negative[i] >= 255 ? 255 : Math.min(255, d[i] * 255 / (255 - negative[i])); d[i] = d[i + 1] = d[i + 2] = 255 * (v / 255) ** 2.2; }
  return img;
}

export function pixelate(img, block, rect = { x: 0, y: 0, w: img.width, h: img.height }) {
  const { width: w, data: d } = img, size = Math.max(1, Math.round(block));
  const x0 = Math.max(0, Math.round(rect.x)), y0 = Math.max(0, Math.round(rect.y)), x1 = Math.min(img.width, Math.round(rect.x + rect.w)), y1 = Math.min(img.height, Math.round(rect.y + rect.h));
  for (let y = y0; y < y1; y += size) for (let x = x0; x < x1; x += size) {
    const sum = [0, 0, 0, 0]; let n = 0;
    for (let j = y; j < Math.min(y + size, y1); j++) for (let i = x; i < Math.min(x + size, x1); i++) { const p = (j * w + i) * 4; for (let c = 0; c < 4; c++) sum[c] += d[p + c]; n++; }
    for (let j = y; j < Math.min(y + size, y1); j++) for (let i = x; i < Math.min(x + size, x1); i++) { const p = (j * w + i) * 4; for (let c = 0; c < 4; c++) d[p + c] = sum[c] / n; }
  }
  return img;
}

export function halftone(img, cell, ink, paper, angle = 45) {
  const { width: w, height: h } = img, g = grays(img), out = blank(w, h), size = Math.max(3, cell);
  const rad = angle * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const sample = (u, v) => { const x = Math.round(u * cos - v * sin), y = Math.round(u * sin + v * cos); return g[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Work on a grid turned by the screen angle.
    const u = x * cos + y * sin, v = -x * sin + y * cos;
    const cu = (Math.floor(u / size) + .5) * size, cv = (Math.floor(v / size) + .5) * size;
    const dark = 1 - sample(cu, cv) / 255, radius = Math.sqrt(dark / Math.PI) * size * 1.08;
    const cover = Math.min(1, Math.max(0, radius - Math.hypot(u - cu, v - cv) + .5));
    const i = (y * w + x) * 4;
    out.data[i] = paper.r + (ink.r - paper.r) * cover; out.data[i + 1] = paper.g + (ink.g - paper.g) * cover; out.data[i + 2] = paper.b + (ink.b - paper.b) * cover; out.data[i + 3] = img.data[i + 3];
  }
  return out;
}

export function vignette(img, strength = .6, size = .5) {
  const { width: w, height: h, data: d } = img;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const far = Math.hypot(x / w - .5, y / h - .5) / Math.SQRT1_2;
    const t = Math.min(1, Math.max(0, (far - size) / (1 - size || 1)));
    const k = 1 - strength * t * t * (3 - 2 * t), i = (y * w + x) * 4;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
  return img;
}
export function grain(img, amount = 25, mono = true, seed = 1) {
  const r = seeded(seed);
  return each(img, (d, i) => { const n = (r() - .5) * 2 * amount; d[i] += n; d[i + 1] += mono ? n : (r() - .5) * 2 * amount; d[i + 2] += mono ? n : (r() - .5) * 2 * amount; });
}

export function hueSat(img, hue = 0, saturation = 0, lightness = 0) {
  const s = 1 + saturation / 100, a = hue * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  // Rotation about the grey axis, weighted so that brightness holds still.
  const m = [
    .213 + cos * .787 - sin * .213, .715 - cos * .715 - sin * .715, .072 - cos * .072 + sin * .928,
    .213 - cos * .213 + sin * .143, .715 + cos * .285 + sin * .140, .072 - cos * .072 - sin * .283,
    .213 - cos * .213 - sin * .787, .715 - cos * .715 + sin * .715, .072 + cos * .928 + sin * .072,
  ];
  const l = lightness / 100;
  return each(img, (d, i) => {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const turned = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
    const y = lum(...turned);
    for (let c = 0; c < 3; c++) { let v = clamp(y + (turned[c] - y) * s); v = l >= 0 ? v + (255 - v) * l : v * (1 + l); d[i + c] = v; }
  });
}
export function adjust(img, { brightness = 0, contrast = 0, saturation = 0, exposure = 0, warmth = 0, tint = 0, highlights = 0, shadows = 0, vibrance = 0 } = {}) {
  const gain = 2 ** exposure, k = (259 * (contrast * 1.28 + 255)) / (255 * (259 - contrast * 1.28));
  const channel = shift => table(v => k * (clamp(v * gain) + brightness * 1.28 + shift - 128) + 128);
  const r = channel(warmth * .5), g = channel(-tint * .5), b = channel(-warmth * .5), s = 1 + saturation / 100;
  return each(img, (d, i) => {
    let R = r[d[i]], G = g[d[i + 1]], B = b[d[i + 2]], y = lum(R, G, B);
    if (shadows || highlights) {
      // Shadows move the dark end and highlights the bright end, leaving the other end alone.
      const t = y / 255, lift = .8 * (shadows * (1 - t) ** 2 + highlights * t * t);
      R = clamp(R + lift); G = clamp(G + lift); B = clamp(B + lift); y = lum(R, G, B);
    }
    // Vibrance strengthens dull colours more than ones that are already vivid.
    const amount = vibrance ? s * (1 + vibrance / 100 * (1 - (Math.max(R, G, B) - Math.min(R, G, B)) / 255)) : s;
    d[i] = y + (R - y) * amount; d[i + 1] = y + (G - y) * amount; d[i + 2] = y + (B - y) * amount;
  });
}
export function vision(img, m) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => linear(i));
  return each(img, (d, i) => { const r = lin[d[i]], g = lin[d[i + 1]], b = lin[d[i + 2]]; for (let k = 0; k < 3; k++) d[i + k] = toGamma(Math.min(1, Math.max(0, m[k * 3] * r + m[k * 3 + 1] * g + m[k * 3 + 2] * b))); });
}

/* cutting things out */
const distance = (d, i, c) => Math.sqrt((2 * (d[i] - c.r) ** 2 + 4 * (d[i + 1] - c.g) ** 2 + 3 * (d[i + 2] - c.b) ** 2) / 9);
const keep = (dist, tolerance, soft) => dist <= tolerance ? 0 : soft && dist < tolerance + soft ? (dist - tolerance) / soft : 1;
export function cornerColour(img) {
  const { width: w, height: h, data: d } = img, seen = new Map();
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  for (const p of border) { const i = p * 4, key = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`, e = seen.get(key) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; seen.set(key, e); }
  const top = [...seen.values()].sort((a, b) => b[0] - a[0])[0];
  return { r: top[1] / top[0], g: top[2] / top[0], b: top[3] / top[0] };
}
// Clears pixels near a colour. With connected set, only those reachable from the edge of the picture go.
export function keyOut(img, colour, { tolerance = 30, soft = 20, connected = true } = {}) {
  const { width: w, height: h, data: d } = img;
  if (!connected) return each(img, (data, i) => { data[i + 3] *= keep(distance(data, i, colour), tolerance, soft); });
  const seen = new Uint8Array(w * h), stack = [];
  const visit = p => { if (!seen[p]) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop(), i = p * 4, k = keep(distance(d, i, colour), tolerance, soft);
    if (k === 1 && d[i + 3] > 0) continue;
    d[i + 3] *= k;
    // The soft fringe is faded but not walked through.
    if (k > 0) continue;
    const x = p % w;
    if (x) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  return img;
}
export function greenScreen(img, { strength = 40, soft = 30, spill = true, screen = 'green' } = {}) {
  const main = screen === 'blue' ? 2 : 1, others = screen === 'blue' ? [0, 1] : [0, 2];
  const limit = 110 - strength;
  return each(img, (d, i) => {
    const rival = Math.max(d[i + others[0]], d[i + others[1]]), excess = d[i + main] - rival;
    if (excess > limit) d[i + 3] = 0;
    else if (excess > limit - soft) d[i + 3] *= (limit - excess) / (soft || 1);
    if (spill && excess > 0 && d[i + 3] > 0) d[i + main] = rival + excess * .15;
  });
}
export function inkOnly(img, { level = 160, soft = 40, ink = null } = {}) {
  return each(img, (d, i) => {
    const y = lum(d[i], d[i + 1], d[i + 2]);
    d[i + 3] *= y <= level - soft ? 1 : y >= level ? 0 : (level - y) / (soft || 1);
    if (ink) { d[i] = ink.r; d[i + 1] = ink.g; d[i + 2] = ink.b; }
  });
}
export function bounds(img, least = 8) {
  const { width: w, height: h, data: d } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > least) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/* reading a picture */
// Median cut: split the box with the widest spread until there are enough boxes.
export function dominant(img, count = 6) {
  const d = img.data, step = Math.max(1, Math.floor(img.width * img.height / 40000)), all = [];
  for (let p = 0; p < img.width * img.height; p += step) { const i = p * 4; if (d[i + 3] > 127) all.push([d[i], d[i + 1], d[i + 2]]); }
  if (!all.length) return [];
  const measure = list => { let best = [0, -1]; for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of list) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } if (hi - lo > best[1]) best = [c, hi - lo]; } return { list, channel: best[0], spread: best[1] }; };
  const boxes = [measure(all)];
  while (boxes.length < count) {
    const box = boxes.filter(b => b.spread > 8).sort((a, b) => b.spread * Math.sqrt(b.list.length) - a.spread * Math.sqrt(a.list.length))[0];
    if (!box) break;
    const list = box.list.sort((a, b) => a[box.channel] - b[box.channel]);
    // Cut at the widest gap near the middle, so one colour is not split in two.
    let cut = list.length >> 1;
    const value = list[cut][box.channel], first = list.findIndex(p => p[box.channel] === value);
    let after = cut; while (after < list.length && list[after][box.channel] === value) after++;
    cut = first > 0 && (cut - first <= after - cut || after >= list.length) ? first : after;
    if (cut <= 0 || cut >= list.length) { box.spread = 0; continue; }
    boxes.splice(boxes.indexOf(box), 1, measure(list.slice(0, cut)), measure(list.slice(cut)));
  }
  return boxes.map(b => { const s = [0, 0, 0]; for (const p of b.list) for (let c = 0; c < 3; c++) s[c] += p[c]; return { r: Math.round(s[0] / b.list.length), g: Math.round(s[1] / b.list.length), b: Math.round(s[2] / b.list.length), share: b.list.length / all.length }; }).sort((a, b) => b.share - a.share);
}
export function toPalette(img, colours) {
  return each(img, (d, i) => {
    let best = colours[0], least = Infinity;
    for (const c of colours) { const far = distance(d, i, c); if (far < least) { least = far; best = c; } }
    d[i] = best.r; d[i + 1] = best.g; d[i + 2] = best.b;
  });
}
export const RAMPS = { classic: '@%#*+=-:. ', detailed: '$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ', blocks: '█▓▒░ ', simple: '#+-. ' };
export function ascii(img, ramp = RAMPS.classic, flip = false) {
  const chars = [...(flip ? [...ramp].reverse().join('') : ramp)], rows = [];
  for (let y = 0; y < img.height; y++) {
    let row = '';
    for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4, a = img.data[i + 3] / 255, value = lum(img.data[i], img.data[i + 1], img.data[i + 2]) * a + (flip ? 0 : 255) * (1 - a); row += chars[Math.min(chars.length - 1, Math.floor(value / 256 * chars.length))]; }
    rows.push(row);
  }
  return rows.join('\n');
}
export function compare(a, b, tolerance = 8) {
  const w = Math.max(a.width, b.width), h = Math.max(a.height, b.height), out = blank(w, h);
  let changed = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, p = x < a.width && y < a.height ? (y * a.width + x) * 4 : -1, q = x < b.width && y < b.height ? (y * b.width + x) * 4 : -1;
    const differs = p < 0 || q < 0 || Math.max(...[0, 1, 2, 3].map(c => Math.abs(a.data[p + c] - b.data[q + c]))) > tolerance;
    const grey = p >= 0 ? 255 - (255 - lum(a.data[p], a.data[p + 1], a.data[p + 2])) * .35 : 255;
    if (differs) { changed++; out.data.set([214, 36, 92, 255], i); } else out.data.set([grey, grey, grey, 255], i);
  }
  return { image: out, changed, total: w * h };
}

// A Windows icon file holding PNG pictures.
export function ico(pictures) {
  const head = 6 + pictures.length * 16, total = head + pictures.reduce((n, p) => n + p.bytes.length, 0);
  const out = new Uint8Array(total), view = new DataView(out.buffer);
  view.setUint16(2, 1, true); view.setUint16(4, pictures.length, true);
  let at = head;
  pictures.forEach((p, n) => {
    const e = 6 + n * 16;
    out[e] = out[e + 1] = p.size >= 256 ? 0 : p.size;
    view.setUint16(e + 4, 1, true); view.setUint16(e + 6, 32, true); view.setUint32(e + 8, p.bytes.length, true); view.setUint32(e + 12, at, true);
    out.set(p.bytes, at); at += p.bytes.length;
  });
  return out;
}
