// Colour arithmetic shared by the design and image tools. No page access.
const clamp = (v, max = 255) => Math.min(max, Math.max(0, v));
const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', grey: '#808080', gray: '#808080', teal: '#008080', navy: '#000080', lime: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', brown: '#a52a2a', transparent: '#00000000' };

export function parseColor(text) {
  let s = String(text).trim().toLowerCase();
  s = NAMED[s] || s;
  let m = s.match(/^#?([0-9a-f]{3,8})$/);
  if (m && [3, 4, 6, 8].includes(m[1].length)) {
    const h = m[1].length < 5 ? [...m[1]].map(c => c + c).join('') : m[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  m = s.match(/^(rgba?|hsla?)\(([^)]*)\)$/);
  if (m) {
    const p = m[2].split(/[\s,/]+/).filter(Boolean);
    const value = (t, full) => { const n = parseFloat(t); if (Number.isNaN(n)) throw new Error(`“${text}” is not a colour.`); return t.endsWith('%') ? n / 100 * full : n; };
    if (p.length < 3) throw new Error(`“${text}” is not a colour.`);
    const a = p[3] === undefined ? 1 : clamp(value(p[3], 1), 1);
    if (m[1].startsWith('rgb')) return { r: clamp(value(p[0], 255)), g: clamp(value(p[1], 255)), b: clamp(value(p[2], 255)), a };
    return { ...fromHsl(parseFloat(p[0]) || 0, clamp(parseFloat(p[1]), 100), clamp(parseFloat(p[2]), 100)), a };
  }
  throw new Error(`“${text}” is not a colour. Try #26583f, rgb(38 88 63) or hsl(147 40% 25%).`);
}

export function fromHsl(h, s, l) {
  s /= 100; l /= 100; h = ((h % 360) + 360) % 360;
  const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255), a: 1 };
}
export const hex = ({ r, g, b, a = 1 }) => `#${[r, g, b, ...(a < 1 ? [a * 255] : [])].map(v => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('')}`;
export function hsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
export function hsv({ r, g, b }) {
  const [h] = hsl({ r, g, b }), max = Math.max(r, g, b), min = Math.min(r, g, b);
  return [h, max ? (max - min) / max * 100 : 0, max / 255 * 100];
}
export function cmyk({ r, g, b }) {
  const k = 1 - Math.max(r, g, b) / 255;
  if (k === 1) return [0, 0, 0, 100];
  return [...[r, g, b].map(v => (1 - v / 255 - k) / (1 - k) * 100), k * 100];
}
export const linear = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export const gamma = v => clamp(Math.round((v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255));
export function oklch({ r, g, b }) {
  const [R, G, B] = [r, g, b].map(linear);
  const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B), m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B), s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, Bb = .0259040371 * l + .7827717662 * m - .808675766 * s;
  const C = Math.hypot(A, Bb);
  return [L, C, C < 1e-4 ? 0 : (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360];
}
export const luminance = ({ r, g, b }) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 });
export const over = (top, under) => mix(under, top, top.a ?? 1);
export const rotate = (c, degrees) => { const [h, s, l] = hsl(c); return fromHsl(h + degrees, s, l); };
export const readable = c => contrast(c, { r: 0, g: 0, b: 0 }) >= contrast(c, { r: 255, g: 255, b: 255 }) ? '#000000' : '#ffffff';
const round = (n, p = 0) => Number(n.toFixed(p));
export const forms = c => {
  const [h, s, l] = hsl(c), [hv, sv, v] = hsv(c), k = cmyk(c), [L, C, H] = oklch(c), alpha = c.a < 1 ? ` / ${round(c.a, 2)}` : '';
  return [['HEX', hex(c)], ['RGB', `rgb(${round(c.r)} ${round(c.g)} ${round(c.b)}${alpha})`], ['HSL', `hsl(${round(h)} ${round(s)}% ${round(l)}%${alpha})`], ['HSV', `hsv(${round(hv)} ${round(sv)}% ${round(v)}%)`], ['OKLCH', `oklch(${round(L * 100, 1)}% ${round(C, 3)} ${round(H, 1)}${alpha})`], ['CMYK (screen estimate)', `cmyk(${k.map(x => `${round(x)}%`).join(' ')})`]];
};
export const scale = c => {
  const white = { r: 255, g: 255, b: 255 }, black = { r: 0, g: 0, b: 0 };
  return [[50, white, .93], [100, white, .85], [200, white, .68], [300, white, .5], [400, white, .26], [500, c, 0], [600, black, .16], [700, black, .32], [800, black, .48], [900, black, .64], [950, black, .76]]
    .map(([name, to, t]) => [name, hex(mix({ ...c, a: 1 }, to === c ? c : to, t))]);
};
export const HARMONIES = { complementary: ['Complementary', [0, 180]], analogous: ['Analogous', [-60, -30, 0, 30, 60]], triadic: ['Triadic', [0, 120, 240]], tetradic: ['Tetradic', [0, 90, 180, 270]], split: ['Split complementary', [0, 150, 210]], mono: ['One hue', null] };
export const harmony = (c, kind) => HARMONIES[kind][1]
  ? HARMONIES[kind][1].map(d => hex(rotate(c, d)))
  : (([h, s]) => [18, 34, 50, 66, 82].map(l => hex(fromHsl(h, s, l))))(hsl(c));
