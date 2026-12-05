// Design: colours, gradients and backgrounds.
import { tool, line, num, sel, check, color, range, file, whole, fmt, randomBelow } from './f.js';
import * as C from './color.js';

const design = (id, icon, name, desc, more) => tool(id, 'design', icon, name, desc, more);
const picked = v => C.parseColor(v.typed?.trim() ? v.typed : v.base);
const BASE = value => [color('base', 'Pick a colour', value), line('typed', 'or type any CSS colour', '', { placeholder: 'hsl(147 40% 25%)' })];
const css = (declaration, extra = {}) => ({ text: declaration, name: 'style.css', mime: 'text/css', ...extra });

const mulberry = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export { mulberry };

export const mesh = ({ colours, seed, spread }) => {
  const r = mulberry(seed);
  const spots = colours.slice(1).map(c => `radial-gradient(at ${Math.round(r() * 100)}% ${Math.round(r() * 100)}%, ${c} 0, transparent ${spread}%)`);
  return `background-color: ${colours[0]};\nbackground-image:\n  ${spots.join(',\n  ')};`;
};

/* colour vision, after Machado, Oliveira and Fernandes (2009), full strength */
export const VISION = {
  protanopia: ['Protanopia (no red cones)', [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998]],
  deuteranopia: ['Deuteranopia (no green cones)', [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881]],
  tritanopia: ['Tritanopia (no blue cones)', [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039]],
  achromatopsia: ['No colour at all', [.2126, .7152, .0722, .2126, .7152, .0722, .2126, .7152, .0722]],
};
export function simulate(data, matrix) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => C.linear(i));
  for (let i = 0; i < data.length; i += 4) {
    const r = lin[data[i]], g = lin[data[i + 1]], b = lin[data[i + 2]];
    for (let k = 0; k < 3; k++) data[i + k] = C.gamma(Math.min(1, Math.max(0, matrix[k * 3] * r + matrix[k * 3 + 1] * g + matrix[k * 3 + 2] * b)));
  }
  return data;
}
async function vision(v) {
  let bitmap;
  try { bitmap = await createImageBitmap(v.files); } catch { throw new Error(`${v.files.name} could not be opened as a picture.`); }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d', { willReadFrequently: true }), out = [];
  for (const [key, [label, matrix]] of Object.entries(VISION)) {
    g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = g.getImageData(0, 0, canvas.width, canvas.height); simulate(image.data, matrix); g.putImageData(image, 0, 0);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    out.push({ name: `${v.files.name.replace(/\.[^.]*$/, '')}-${key}.png`, blob, note: label });
  }
  bitmap.close();
  return { files: out, zipName: 'colour-vision.zip', after: 'A model of how colours may appear. People differ, so treat it as a check and not a verdict.' };
}

export default [
  design('color-tools', 'pipette', 'Colour picker and converter', 'Read a colour in every common form, with shades and matches.', {
    fields: [...BASE('#26583f'), sel('harmony', 'Matching colours', Object.entries(C.HARMONIES).map(([k, [n]]) => [k, n]))],
    run: v => { const c = picked(v); return { rows: [...C.forms(c), ['Contrast with white', `${C.contrast(c, C.parseColor('white')).toFixed(2)} : 1`], ['Contrast with black', `${C.contrast(c, C.parseColor('black')).toFixed(2)} : 1`]], swatches: [...C.harmony(c, v.harmony), ...C.scale(c).map(([n, h]) => [h, `${n} ${h}`])] }; },
  }),
  design('palette-generator', 'swatch-book', 'Palette generator', 'A matching set of colours and shades from one starting point.', {
    fields: [...BASE('#a03f2a'), sel('harmony', 'Scheme', Object.entries(C.HARMONIES).map(([k, [n]]) => [k, n]), 'analogous'), check('surprise', 'Ignore my colour and surprise me')], button: 'Make a new palette',
    run: v => {
      const c = v.surprise ? C.fromHsl(randomBelow(360), 35 + randomBelow(50), 30 + randomBelow(35)) : picked(v);
      const main = C.harmony(c, v.harmony);
      const vars = main.flatMap((h, i) => C.scale(C.parseColor(h)).map(([n, s]) => `  --color-${i + 1}-${n}: ${s};`));
      return { swatches: main, ...css(`:root {\n${vars.join('\n')}\n}`, { name: 'palette.css' }) };
    },
  }),
  design('gradient-generator', 'blend', 'Gradient generator', 'Build a CSS gradient and copy the code.', {
    fields: [sel('kind', 'Type', [['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']]), range('angle', 'Angle', 135, 0, 360, 1), color('one', 'Start', '#26583f'), color('two', 'End', '#9fd3b3'), check('three', 'Add a middle colour'), color('middle', 'Middle', '#e2bf70'), range('mid', 'Middle position, %', 50, 1, 99, 1)],
    run: v => {
      const stops = [v.one, ...(v.three ? [`${v.middle} ${v.mid}%`] : []), v.two].join(', ');
      const value = v.kind === 'linear' ? `linear-gradient(${v.angle}deg, ${stops})` : v.kind === 'radial' ? `radial-gradient(circle, ${stops})` : `conic-gradient(from ${v.angle}deg, ${stops}, ${v.one})`;
      return { stage: { background: `background: ${value}`, content: '', style: 'min-height: 180px' }, ...css(`background: ${value};`) };
    },
  }),
  design('contrast-checker', 'contrast', 'Contrast checker', 'Test text and background colours against the WCAG levels.', {
    fields: [color('ink', 'Text colour', '#50605a'), color('paper', 'Background', '#e8eee3'), line('typedInk', 'or type the text colour', ''), line('typedPaper', 'or type the background', '')],
    run: v => {
      const back = C.over(C.parseColor(v.typedPaper.trim() || v.paper), C.parseColor('white')), ink = C.over(C.parseColor(v.typedInk.trim() || v.ink), back), ratio = C.contrast(ink, back);
      const pass = need => ratio >= need ? 'Passes' : 'Fails';
      return { headline: [`${(Math.floor(ratio * 100) / 100).toFixed(2)} : 1`, ratio >= 7 ? 'Excellent' : ratio >= 4.5 ? 'Good for text' : ratio >= 3 ? 'Large text only' : 'Too faint'], stage: { background: `background: ${C.hex(back)}`, style: `color: ${C.hex(ink)}; font-size: 18px; text-align: center; max-width: 36ch`, content: 'Small jobs, simply sorted. This sentence is set in your colours so you can judge it by eye.' }, table: { head: ['Check', 'Needs', 'Result'], rows: [['Normal text, AA', '4.5', pass(4.5)], ['Normal text, AAA', '7', pass(7)], ['Large text, AA', '3', pass(3)], ['Large text, AAA', '4.5', pass(4.5)], ['Icons and controls, AA', '3', pass(3)]], name: 'contrast.csv' } };
    },
  }),
  design('color-blindness-simulator', 'glasses', 'Colour blindness simulator', 'See a picture the way different kinds of colour vision might.', {
    fields: [file('files', 'Drop a picture', 'image/*')], browserOnly: true, accept: 'image/*', run: vision, stack: true,
  }),
  design('mesh-gradient-generator', 'grid-2x2', 'Mesh gradient generator', 'Soft multi-colour backgrounds in plain CSS.', {
    fields: [color('a', 'Base', '#e8eee3'), color('b', 'Colour 2', '#9fd3b3'), color('c', 'Colour 3', '#e2bf70'), color('d', 'Colour 4', '#8cc6e0'), color('e', 'Colour 5', '#efa08c'), num('seed', 'Layout number', 7), range('spread', 'Softness', 55, 25, 90, 1)],
    run: v => { const value = mesh({ colours: [v.a, v.b, v.c, v.d, v.e], seed: whole(v.seed, 'the layout number', 0, 1e9), spread: v.spread }); return { stage: { background: value, content: '', style: 'min-height: 220px' }, ...css(value) }; },
  }),
  design('background-generator', 'wallpaper', 'Background generator', 'Download a gradient wallpaper at any size.', {
    fields: [sel('look', 'Look', [['mesh', 'Soft blobs'], ['linear', 'Gradient'], ['bands', 'Bands']]), color('a', 'Colour 1', '#26583f'), color('b', 'Colour 2', '#9fd3b3'), color('c', 'Colour 3', '#e2bf70'), num('w', 'Width', 1920), num('h', 'Height', 1080), num('seed', 'Layout number', 3)], resultTitle: 'Picture',
    run: v => {
      const w = whole(v.w, 'the width', 16, 8000), h = whole(v.h, 'the height', 16, 8000), r = mulberry(whole(v.seed, 'the layout number', 0, 1e9));
      let body;
      if (v.look === 'linear') body = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.a}"/><stop offset=".55" stop-color="${v.b}"/><stop offset="1" stop-color="${v.c}"/></linearGradient><rect width="${w}" height="${h}" fill="url(#g)"/>`;
      else if (v.look === 'bands') body = `<rect width="${w}" height="${h}" fill="${v.a}"/>${[v.b, v.c, v.b, v.c].map((fill, i) => { const y = h * (.2 + i * .2), amp = h * (.04 + r() * .08); return `<path fill="${fill}" fill-opacity="${.55 + i * .1}" d="M0 ${y.toFixed(1)} C ${w * .3} ${(y - amp).toFixed(1)} ${w * .65} ${(y + amp).toFixed(1)} ${w} ${(y - amp * (r() - .5)).toFixed(1)} V ${h} H 0 Z"/>`; }).join('')}`;
      else body = `<rect width="${w}" height="${h}" fill="${v.a}"/>${Array.from({ length: 7 }, (_, i) => { const fill = [v.b, v.c][i % 2]; return `<radialGradient id="s${i}"><stop offset="0" stop-color="${fill}" stop-opacity=".9"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></radialGradient><circle cx="${Math.round(r() * w)}" cy="${Math.round(r() * h)}" r="${Math.round((.2 + r() * .35) * Math.max(w, h))}" fill="url(#s${i})"/>`; }).join('')}`;
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`, svgName: 'background.svg', png: 'background.png', rows: [['Size', `${fmt(w)} × ${fmt(h)}`]] };
    },
  }),
];
