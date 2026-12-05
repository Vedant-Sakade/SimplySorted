import fs from 'node:fs';
import { parseColor, hex, forms, contrast, fromHsl, oklch, scale, harmony } from '../src/assets/js/kits/color.js';
import { clampCss, blob } from '../src/assets/js/kits/design-css.js';
import { simulate, VISION } from '../src/assets/js/kits/design-color.js';
import { optimise, inspect, svgSize, parseSvg, standalone, readFont, patternSvg, SHAPES } from '../src/assets/js/kits/design-art.js';
import { readXml } from '../src/assets/js/kits/markup.js';

export default async ({ test, call, assert }) => {
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];
  const is = (name, id, given, check) => test(`${id}: ${name}`, async () => check(await call(id, given)));
  const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

  await test('color-tools: reading and writing', () => { assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 }); assert.equal(hex(parseColor('rgb(38 88 63)')), '#26583f'); assert.equal(hex(parseColor('rgb(38, 88, 63, 50%)')), '#26583f80'); assert.equal(hex(parseColor('hsl(0 100% 50%)')), '#ff0000'); assert.equal(hex(fromHsl(240, 100, 50)), '#0000ff'); for (const bad of ['', '#12', 'rgb()', 'nope']) assert.throws(() => parseColor(bad), bad); });
  await test('color-tools: known conversions', () => { const f = Object.fromEntries(forms(parseColor('#ff0000'))); assert.equal(f.HSL, 'hsl(0 100% 50%)'); assert.equal(f['CMYK (screen estimate)'], 'cmyk(0% 100% 100% 0%)'); const [L, C, H] = oklch(parseColor('#ff0000')); near(L, .628, .001); near(C, .2577, .001); near(H, 29.23, .1); near(oklch(parseColor('#ffffff'))[0], 1, .001); });
  await test('palette-generator: scales and harmonies', () => { assert.equal(scale(parseColor('#26583f'))[5][1], '#26583f'); assert.deepEqual(harmony(parseColor('#ff0000'), 'triadic'), ['#ff0000', '#00ff00', '#0000ff']); });
  await is('black on white', 'contrast-checker', { ink: '#000000', paper: '#ffffff', typedInk: '', typedPaper: '' }, o => assert.equal(o.headline[0], '21.00 : 1'));
  await test('contrast-checker: grey', () => near(contrast(parseColor('#767676'), parseColor('#fff')), 4.54, .01));
  await test('color-blindness-simulator: grey stays grey', () => { for (const [, m] of Object.values(VISION)) { const out = simulate(new Uint8ClampedArray([128, 128, 128, 255, 255, 255, 255, 255]), m); for (const k of [0, 1, 2]) { near(out[k], 128, 1); near(out[4 + k], 255, 1); } } });
  await test('clamp-generator: meets both ends', () => { assert.equal(clampCss({ min: 16, max: 24, from: 400, to: 1200 }), 'clamp(1rem, 0.75rem + 1vw, 1.5rem)'); });
  await is('steps', 'type-scale', { base: 16, ratio: '1.5', up: 2, down: 0 }, o => assert.match(o.text, /--size-2: 2\.25rem/));
  await is('rewrite', 'px-to-rem', { text: 'a{margin:-8px 24px;border:1px solid}', root: 16, way: 'rem', hair: true }, o => assert.equal(o.text, 'a{margin:-0.5rem 1.5rem;border:1px solid}'));
  await is('single', 'px-to-rem', { text: '24px', root: 16 }, o => assert.equal(row(o, 'rem'), '1.5rem'));
  await is('vw', 'viewport-calculator', { px: 144, w: 1440, h: 900 }, o => assert.equal(row(o, 'Of the width'), '10vw'));
  await is('columns', 'grid-calculator', { width: 1200, columns: 12, gutter: 24, margin: 0, unit: 8, value: 45 }, o => { assert.equal(row(o, 'Column width'), '78px'); assert.equal(row(o, '45 px snapped') ?? row(o, '45px snapped'), '48px'); });
  await is('phi', 'golden-ratio', { value: 1000 }, o => assert.equal(row(o, 'Times 1.618'), 1618.034));
  await test('css-blob-generator: closed and repeatable', () => { const a = blob({ points: 6, wobble: 30, seed: 1 }); assert.equal(a, blob({ points: 6, wobble: 30, seed: 1 })); assert.equal(a.match(/C/g).length, 6); assert.ok(a.endsWith('Z') && !/NaN/.test(a)); });
  await test('svg-optimizer: smaller, still valid, same drawing parts', async () => { const o = await call('svg-optimizer'); readXml(o.text); assert.ok(!/inkscape|metadata|<!--|<\?xml|000000/.test(o.text), o.text); assert.match(o.text, /<rect x="10" y="10"/); assert.match(o.text, /d="M60\.12,100\.99C80\.5,40\.25,?\s*160,40\.25 180\.75,100\.5"/); });
  await test('svg-optimizer: words and styles keep their spaces', () => assert.equal(optimise('<svg xmlns="a"><text x="1.50"><tspan>a</tspan> b </text><style>.a { fill: red }</style><g id="keep"/></svg>'), '<svg xmlns="a"><text x="1.5"><tspan>a</tspan> b </text><style>.a { fill: red }</style><g id="keep"/></svg>'));
  await test('svg-inspector: warnings and sizes', () => { const r = inspect('<svg viewBox="0 0 10 20" onload="x()"><script/><image href="https://a.example/x.png"/><rect style="fill: #abc"/></svg>'); assert.equal(r.warnings.length, 3); assert.deepEqual(r.colours, [['#abc', 1]]); assert.deepEqual([r.dim.width, r.dim.height], [10, 20]); assert.equal(svgSize(parseSvg('<svg width="1in" viewBox="0 0 2 1"/>').root).height, 48); assert.throws(() => parseSvg('<html></html>'), /not an SVG/); });
  await test('svg-to-png: size is written in', () => assert.equal(standalone('<svg width="5" height="5"><a/></svg>', 100, 100), '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 5 5"><a/></svg>'));
  await test('pattern-generator: every pattern is well formed', () => { for (const shape of Object.keys(SHAPES)) { const s = patternSvg({ shape, ink: '#000', paper: '#fff', size: 32, stroke: 2, angle: 10, w: 100, h: 100 }); readXml(s); assert.ok(!/NaN|undefined/.test(s), shape); } });
  const font = '/System/Library/Fonts/Supplemental/Arial.ttf';
  if (fs.existsSync(font)) await test('font-inspector: reads names from a real font', async () => { const f = await readFont(new Uint8Array(fs.readFileSync(font))); assert.equal(f.names.Family, 'Arial'); assert.ok(f.glyphs > 200); assert.equal(f.unitsPerEm, 2048); });
};
