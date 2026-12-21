// Picture filters and cut-outs.
import { sel, check, color, range, num, whole } from './f.js';
import { image, pictures, saveAs, filtered, each, pixels, paint, flatten, canvasOf, brush } from './imagekit.js';
import * as P from './pixels.js';
import { parseColor } from './color.js';
import { VISION } from './design-color.js';

const amount = (label = 'Strength', value = 100, min = 0, max = 100) => range('amount', label, value, min, max, 1);
const part = v => v.amount / 100;
// Sizes given in pictures 1,000 pixels wide grow with the picture, so results look alike at any size.
const scaled = (img, n) => n * Math.max(img.width, img.height) / 1000;

const GAMEBOY = ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'].map(parseColor);
function pixelArt(img, v) {
  P.pixelate(img, Math.max(1, Math.round(scaled(img, v.block))));
  if (v.colours === 'gameboy') {
    const d = P.posterize(P.grayscale(img), 4).data;
    for (let i = 0; i < d.length; i += 4) { const c = GAMEBOY[Math.round(d[i] / 85)]; d[i] = c.r; d[i + 1] = c.g; d[i + 2] = c.b; }
  } else if (v.colours === 'mono') P.threshold(img, P.otsu(img));
  else if (v.colours !== 'all') P.toPalette(img, P.dominant(img, Number(v.colours)));
}

const LOOKS = {
  none: ['None', () => {}],
  bright: ['Bright', img => P.adjust(img, { brightness: 8, contrast: 8, saturation: 12 })],
  punch: ['Punchy', img => P.adjust(img, { contrast: 24, saturation: 28 })],
  soft: ['Soft', img => P.adjust(img, { contrast: -18, brightness: 6, saturation: -8 })],
  warm: ['Warm', img => P.adjust(img, { warmth: 36, saturation: 8 })],
  cool: ['Cool', img => P.adjust(img, { warmth: -36 })],
  faded: ['Faded film', img => { P.adjust(img, { contrast: -22, brightness: 10, saturation: -25, warmth: 14 }); P.grain(img, 9); }],
  mono: ['Black and white', img => P.adjust(P.grayscale(img), { contrast: 14 })],
  noir: ['Noir', img => { P.adjust(P.grayscale(img), { contrast: 38, brightness: -8 }); P.vignette(img, .65, .35); }],
  vintage: ['Vintage', img => { P.sepia(img, .55); P.adjust(img, { contrast: -8 }); P.vignette(img, .4, .45); }],
  dramatic: ['Dramatic', img => { P.sharpen(img, .6, 2); P.adjust(img, { contrast: 30, saturation: -20, exposure: -.15 }); }],
};
const EFFECTS = {
  duotone: ['Duotone', (img, v) => P.duotone(img, parseColor(v.one), parseColor(v.two))],
  posterize: ['Posterize', (img, v) => P.posterize(img, 2 + Math.round(8 * (1 - v.amount / 100)))],
  pixelate: ['Pixelate', (img, v) => P.pixelate(img, scaled(img, 2 + v.amount / 3))],
  halftone: ['Halftone', (img, v) => P.halftone(img, scaled(img, 4 + v.amount / 8), parseColor(v.one), parseColor(v.two))],
  sketch: ['Pencil sketch', (img, v) => P.sketch(img, scaled(img, 1 + v.amount / 8))],
  emboss: ['Emboss', (img, v) => P.emboss(img, .3 + v.amount / 40)],
  edges: ['Edges', (img, v) => P.edges(img, .3 + v.amount / 50)],
  grain: ['Film grain', (img, v) => P.grain(img, v.amount * .8)],
  vignette: ['Vignette', (img, v) => P.vignette(img, v.amount / 100, .35)],
  solarize: ['Solarize', (img, v) => P.solarize(img, 255 - v.amount * 2.2)],
};

const cut = (id, icon, name, desc, suffix, fields, change, more = {}) => image(id, icon, name, desc, {
  fields: [pictures(), ...fields, check('trim', 'Trim the empty space around it')],
  run: (v, ctx) => each(v, ctx, canvas => {
    const img = pixels(canvas); change(img, v); paint(canvas, img);
    if (!v.trim) return canvas;
    const box = P.bounds(img);
    if (!box) throw new Error('Nothing is left of the picture. Lower the strength.');
    const out = canvasOf(box.w, box.h); brush(out).drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    return out;
  }, { suffix, format: 'png' }),
  ...more,
});

export default [
  image('photo-editor', 'sliders-horizontal', 'Photo editor', 'Light, colour, detail and framing in one place.', {
    fields: [pictures(), range('exposure', 'Exposure', 0, -200, 200, 5), range('brightness', 'Brightness', 0, -100, 100, 1), range('contrast', 'Contrast', 0, -100, 100, 1), range('highlights', 'Highlights', 0, -100, 100, 1), range('shadows', 'Shadows', 0, -100, 100, 1), range('saturation', 'Saturation', 0, -100, 100, 1), range('vibrance', 'Vibrance', 0, -100, 100, 1), range('warmth', 'Warmth', 0, -100, 100, 1), range('tint', 'Tint, green to pink', 0, -100, 100, 1), range('sharp', 'Sharpen', 0, 0, 100, 1), range('soft', 'Blur', 0, 0, 40, 1), range('edge', 'Vignette', 0, 0, 100, 1), range('grain', 'Grain', 0, 0, 100, 1), sel('turn', 'Turn', [[0, 'None'], [90, 'Right'], [180, 'Half'], [270, 'Left']]), sel('flip', 'Mirror', [['none', 'None'], ['h', 'Left to right'], ['v', 'Top to bottom']]), saveAs('jpg')],
    stack: false,
    run: (v, ctx) => each(v, ctx, async canvas => {
      const img = pixels(canvas);
      const tone = ['brightness', 'contrast', 'saturation', 'warmth', 'tint', 'highlights', 'shadows', 'vibrance'];
      if (v.exposure || tone.some(k => v[k])) P.adjust(img, { exposure: v.exposure / 100, ...Object.fromEntries(tone.map(k => [k, v[k]])) });
      if (v.soft) P.blur(img, scaled(img, v.soft / 3));
      if (v.sharp) P.sharpen(img, v.sharp / 50, Math.max(1, scaled(img, 1)));
      if (v.edge) P.vignette(img, v.edge / 100, .4);
      if (v.grain) P.grain(img, v.grain * .6);
      paint(canvas, img);
      const { render } = await import('../imaging.js');
      return Number(v.turn) || v.flip !== 'none' ? render(canvas, canvas.width, canvas.height, { turn: Number(v.turn), flip: v.flip }) : canvas;
    }, { suffix: 'edited' }),
  }),
  filtered('image-filters', 'wand-sparkles', 'Image filters', 'Ready-made looks, from soft film to hard noir.', 'filtered',
    [sel('look', 'Look', Object.entries(LOOKS).map(([k, [n]]) => [k, n]), 'punch'), amount()],
    (img, v) => { const done = P.copy(img); LOOKS[v.look][1](done); const k = part(v); for (let i = 0; i < img.data.length; i++) img.data[i] += (done.data[i] - img.data[i]) * k; }),
  filtered('image-effects', 'sparkles', 'Image effects', 'Artistic effects with one control for strength.', 'effect',
    [sel('effect', 'Effect', Object.entries(EFFECTS).map(([k, [n]]) => [k, n])), amount('Strength', 50), color('one', 'Dark colour', '#14352a'), color('two', 'Light colour', '#f2e8c9')],
    (img, v) => EFFECTS[v.effect][1](img, v)),
  filtered('grayscale-image', 'contrast', 'Grayscale image', 'Take the colour out of a picture, fully or partly.', 'grayscale', [amount()], (img, v) => P.grayscale(img, part(v))),
  filtered('sepia-filter', 'sunset', 'Sepia filter', 'The brown tone of old photographs.', 'sepia', [amount()], (img, v) => P.sepia(img, part(v))),
  filtered('invert-image', 'square-split-horizontal', 'Invert image', 'Turn a picture into its negative.', 'inverted', [amount()], (img, v) => P.invert(img, part(v))),
  filtered('duotone-generator', 'blend', 'Duotone generator', 'Repaint a picture in two colours.', 'duotone', [color('one', 'Shadows', '#17294a'), color('two', 'Highlights', '#f3c9a0')], (img, v) => P.duotone(img, parseColor(v.one), parseColor(v.two)), { strength: true }),
  filtered('posterize-image', 'layers', 'Posterize image', 'Reduce a picture to a few flat tones.', 'posterized', [range('levels', 'Tones per colour', 4, 2, 16, 1)], (img, v) => P.posterize(img, v.levels), { strength: true }),
  filtered('threshold-image', 'circle-slash-2', 'Black and white threshold', 'Pure black and white, split at the level you choose.', 'threshold', [check('auto', 'Choose the level for me', true), range('level', 'Level', 128, 1, 254, 1)], (img, v) => P.threshold(img, v.auto ? P.otsu(img) : v.level), { strength: true }),
  filtered('emboss-image', 'stamp', 'Emboss image', 'Make a picture look pressed into metal or paper.', 'embossed', [range('amount', 'Depth', 40, 5, 100, 1), range('angle', 'Light from', 135, 0, 315, 45)], (img, v) => P.emboss(img, v.amount / 30, v.angle)),
  filtered('edge-detection', 'scan', 'Edge detection', 'Draw only the outlines found in a picture.', 'edges', [range('amount', 'Sensitivity', 60, 10, 200, 1), check('dark', 'Dark lines on white', true)], (img, v) => P.edges(img, v.amount / 60, v.dark)),
  filtered('photo-to-sketch', 'pencil', 'Photo to sketch', 'Redraw a picture so it looks sketched by hand.', 'sketch', [range('soft', 'Line width', 8, 1, 40, 1)], (img, v) => P.sketch(img, scaled(img, v.soft)), { strength: true }),
  filtered('halftone-generator', 'grip', 'Halftone generator', 'Newsprint dots in any two colours.', 'halftone', [range('cell', 'Dot spacing', 10, 4, 40, 1), range('angle', 'Screen angle', 45, 0, 90, 1), color('ink', 'Dots', '#16201b'), color('paper', 'Paper', '#f3efe2')], (img, v) => P.halftone(img, scaled(img, v.cell), parseColor(v.ink), parseColor(v.paper), v.angle)),
  filtered('pixel-art-maker', 'grid-3x3', 'Pixel art maker', 'Chunky pixels and a small set of colours.', 'pixel-art', [range('block', 'Pixel size', 14, 3, 60, 1), sel('colours', 'Colours', [['16', '16'], ['8', '8'], ['32', '32'], ['gameboy', 'Handheld greens'], ['mono', 'Black and white'], ['all', 'All']])], pixelArt, { strength: true }),
  filtered('colorize-image', 'paint-bucket', 'Colorize image', 'Wash a picture in one colour, keeping light and shade.', 'colorized', [color('tint', 'Colour', '#2f7d6d'), amount()], (img, v) => P.colorize(img, parseColor(v.tint), part(v))),
  filtered('vignette-effect', 'aperture', 'Vignette effect', 'Darken the corners and draw the eye inward.', 'vignette', [amount('Darkness', 70), range('clear', 'Clear centre', 35, 0, 90, 1)], (img, v) => P.vignette(img, part(v), v.clear / 100)),
  filtered('film-grain', 'film', 'Film grain', 'Add the speckle of film stock.', 'grain', [amount('Grain', 30), check('mono', 'Grey grain', true), num('seed', 'Pattern number', 1)], (img, v) => P.grain(img, v.amount * .9, v.mono, whole(v.seed, 'the pattern number', 0, 1e9)), { strength: true }),
  filtered('blur-image', 'droplets', 'Blur image', 'Soften a whole picture.', 'blurred', [range('radius', 'Blur', 8, 1, 80, 1)], (img, v) => P.blur(img, scaled(img, v.radius)), { strength: true }),
  filtered('sharpen-image', 'triangle', 'Sharpen image', 'Bring out edges and fine detail.', 'sharpened', [range('amount', 'Strength', 80, 5, 300, 5), range('radius', 'Radius', 2, 1, 10, 1)], (img, v) => P.sharpen(img, v.amount / 100, v.radius)),
  filtered('gamma-correction', 'sun-dim', 'Gamma correction', 'Lift or deepen the middle tones without losing black or white.', 'gamma', [range('g', 'Gamma, %', 140, 20, 300, 5)], (img, v) => P.gamma(img, v.g / 100), { strength: true }),
  filtered('hue-shift', 'rainbow', 'Hue and saturation', 'Turn the colours round the wheel, and make them richer or paler.', 'hue', [range('hue', 'Hue', 90, -180, 180, 1), range('sat', 'Saturation', 0, -100, 100, 1), range('light', 'Lightness', 0, -100, 100, 1)], (img, v) => P.hueSat(img, v.hue, v.sat, v.light)),
  filtered('solarize-image', 'sun', 'Solarize image', 'Reverse the bright tones, a darkroom accident turned effect.', 'solarized', [range('level', 'Reverse above', 128, 0, 255, 1)], (img, v) => P.solarize(img, v.level)),
  filtered('image-color-blindness', 'eye', 'Colour blindness preview', 'Save a picture as someone with different colour vision might see it.', 'vision', [sel('kind', 'Kind', Object.entries(VISION).map(([k, [n]]) => [k, n]), 'deuteranopia')], (img, v) => P.vision(img, VISION[v.kind][1]), { help: 'A model of how colours may appear. People differ, so treat it as a check and not a verdict.' }),

  cut('remove-background', 'scissors', 'Remove plain background', 'Make a single-colour background transparent.', 'no-background', [check('auto', 'Find the background colour for me', true), color('key', 'Or choose it', '#ffffff'), range('tolerance', 'Tolerance', 30, 0, 150, 1), range('soft', 'Soft edge', 20, 0, 100, 1), check('inside', 'Also clear matching areas inside the subject')],
    (img, v) => P.keyOut(img, v.auto ? P.cornerColour(img) : parseColor(v.key), { tolerance: v.tolerance, soft: v.soft, connected: !v.inside }), { help: 'Works on plain, even backgrounds such as studio paper or a flat wall. It does not recognise people or objects.' }),
  cut('remove-white-background', 'eraser', 'Remove white background', 'Cut away white paper or a white backdrop.', 'transparent', [range('tolerance', 'Tolerance', 20, 0, 120, 1), range('soft', 'Soft edge', 20, 0, 100, 1), check('inside', 'Also clear white areas inside the subject')],
    (img, v) => P.keyOut(img, { r: 255, g: 255, b: 255 }, { tolerance: v.tolerance, soft: v.soft, connected: !v.inside })),
  cut('signature-extractor', 'signature', 'Signature extractor', 'Lift a signature off a photo of paper.', 'signature', [range('level', 'Paper is lighter than', 150, 30, 250, 1), range('soft', 'Soft edge', 50, 0, 120, 1), sel('ink', 'Ink', [['keep', 'As photographed'], ['#101418', 'Black'], ['#1b3a8a', 'Blue']])],
    (img, v) => P.inkOnly(img, { level: v.level, soft: v.soft, ink: v.ink === 'keep' ? null : parseColor(v.ink) })),
  cut('green-screen-remover', 'clapperboard', 'Green screen remover', 'Key out a green or blue backdrop.', 'keyed', [sel('screen', 'Backdrop', [['green', 'Green'], ['blue', 'Blue']]), range('strength', 'Strength', 70, 0, 108, 1), range('soft', 'Soft edge', 30, 0, 100, 1), check('spill', 'Remove the colour cast', true)],
    (img, v) => P.greenScreen(img, { screen: v.screen, strength: v.strength, soft: v.soft, spill: v.spill })),
];
