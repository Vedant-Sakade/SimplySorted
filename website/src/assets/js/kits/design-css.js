// Design: CSS you can copy, and the sums behind layouts and type.
import { tool, textTool, line, num, sel, check, color, range, need, positive, whole, fmt } from './f.js';
import * as C from './color.js';
import { mulberry } from './design-color.js';

const design = (id, icon, name, desc, more) => tool(id, 'design', icon, name, desc, more);
const n = v => Number(v.toFixed(4));
const css = text => ({ text, name: 'style.css', mime: 'text/css' });
// A preview and the code that produced it.
const show = (code, { back = '#e8eee3', sample = '', style = '', extra = {} } = {}) => ({ stage: { background: `background: ${back}`, content: sample, style }, ...css(code), ...extra });
const BOX = 'width: 200px; height: 130px; display: grid; place-items: center;';
const rgba = (hexColour, opacity) => { const c = C.parseColor(hexColour); return `rgb(${c.r} ${c.g} ${c.b} / ${n(opacity / 100)})`; };
const shade = (hexColour, t) => { const c = C.parseColor(hexColour); return C.hex(C.mix(c, C.parseColor(t > 0 ? 'white' : 'black'), Math.abs(t))); };

export const clampCss = ({ min, max, from, to, root = 16 }) => {
  if (to === from) throw new Error('The two screen widths have to differ.');
  const slope = (max - min) / (to - from), base = min - slope * from;
  const sign = slope < 0 ? '-' : '+';
  return `clamp(${n(Math.min(min, max) / root)}rem, ${n(base / root)}rem ${sign} ${n(Math.abs(slope) * 100)}vw, ${n(Math.max(min, max) / root)}rem)`;
};
const fluid = v => {
  positive(v.min, 'the smaller size'); positive(v.max, 'the larger size'); positive(v.from, 'the narrow width'); positive(v.to, 'the wide width'); positive(v.root, 'the root size');
  if (v.to <= v.from) throw new Error('The wide screen has to be wider than the narrow one.');
  return clampCss(v);
};
const FLUID = (min, max) => [num('min', 'Size on a narrow screen, px', min), num('max', 'Size on a wide screen, px', max), num('from', 'Narrow screen, px', 360), num('to', 'Wide screen, px', 1280), num('root', 'Root font size, px', 16)];
const at = (v, width) => Math.min(Math.max(v.min, v.max), Math.max(Math.min(v.min, v.max), v.min + (v.max - v.min) * (width - v.from) / (v.to - v.from)));

export const RATIOS = [['1.067', 'Minor second 1.067'], ['1.125', 'Major second 1.125'], ['1.2', 'Minor third 1.2'], ['1.25', 'Major third 1.25'], ['1.333', 'Perfect fourth 1.333'], ['1.414', 'Augmented fourth 1.414'], ['1.5', 'Perfect fifth 1.5'], ['1.618', 'Golden ratio 1.618']];
export const PHI = (1 + Math.sqrt(5)) / 2;

export const blob = ({ points, wobble, seed }) => {
  const r = mulberry(seed);
  const p = Array.from({ length: points }, (_, i) => { const a = i / points * Math.PI * 2, d = 100 - r() * wobble; return [100 + Math.cos(a) * d, 100 + Math.sin(a) * d]; });
  const get = i => p[(i + points) % points];
  let d = `M${n(p[0][0])} ${n(p[0][1])}`;
  // A smooth closed curve through every point.
  for (let i = 0; i < points; i++) {
    const [a, b, c, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(2)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(2)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(2)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(2)} ${c[0].toFixed(2)} ${c[1].toFixed(2)}`;
  }
  return `${d}Z`;
};

export const PATTERNS = {
  dots: ['Dots', (a, b, s) => ({ image: `radial-gradient(${a} ${n(s * .14)}px, transparent ${n(s * .14 + .5)}px)`, size: `${s}px ${s}px`, back: b })],
  grid: ['Grid', (a, b, s) => ({ image: `linear-gradient(${a} 1px, transparent 1px), linear-gradient(90deg, ${a} 1px, transparent 1px)`, size: `${s}px ${s}px`, back: b })],
  stripes: ['Diagonal stripes', (a, b, s) => ({ image: `repeating-linear-gradient(45deg, ${a} 0 ${n(s / 2)}px, ${b} ${n(s / 2)}px ${s}px)`, back: b })],
  lines: ['Ruled lines', (a, b, s) => ({ image: `repeating-linear-gradient(${b} 0 ${s - 1}px, ${a} ${s - 1}px ${s}px)`, back: b })],
  checks: ['Checkerboard', (a, b, s) => ({ image: `conic-gradient(${a} 25%, ${b} 0 50%, ${a} 0 75%, ${b} 0)`, size: `${s}px ${s}px`, back: b })],
  waves: ['Scallops', (a, b, s) => ({ image: `radial-gradient(circle at 50% 100%, ${b} 30%, ${a} 31% 38%, ${b} 39% 55%, ${a} 56% 63%, ${b} 64%)`, size: `${s}px ${n(s / 2)}px`, back: b })],
  zigzag: ['Zigzag', (a, b, s) => ({ image: `linear-gradient(135deg, ${a} 25%, transparent 25%), linear-gradient(225deg, ${a} 25%, transparent 25%), linear-gradient(315deg, ${a} 25%, transparent 25%), linear-gradient(45deg, ${a} 25%, transparent 25%)`, size: `${s}px ${s}px`, position: `${n(-s / 2)}px 0, ${n(-s / 2)}px 0, 0 0, 0 0`, back: b })],
};

const noiseUrl = (frequency, octaves, opacity) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='${octaves}' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`)}")`;

export default [
  design('css-shadow', 'box', 'Box shadow generator', 'Shape a box shadow and copy the CSS.', {
    fields: [range('x', 'Right', 0, -60, 60), range('y', 'Down', 12, -60, 60), range('blur', 'Blur', 30, 0, 120), range('spread', 'Spread', -4, -40, 60), color('shadow', 'Shadow colour', '#1a1f1b'), range('opacity', 'Opacity, %', 25, 0, 100), check('inset', 'Inside the box'), check('double', 'Add a tight second layer', true)],
    run: v => { const first = `${v.inset ? 'inset ' : ''}${v.x}px ${v.y}px ${v.blur}px ${v.spread}px ${rgba(v.shadow, v.opacity)}`; const value = v.double ? `${first}, ${v.inset ? 'inset ' : ''}0 1px 3px ${rgba(v.shadow, v.opacity / 2)}` : first; return show(`box-shadow: ${value};`, { style: `${BOX} background: #fff; border-radius: 16px; box-shadow: ${value}` }); },
  }),
  design('border-radius', 'square-round-corner', 'Border radius generator', 'Round each corner by hand, including oval corners.', {
    fields: [range('tl', 'Top left', 32, 0, 100), range('tr', 'Top right', 8, 0, 100), range('br', 'Bottom right', 32, 0, 100), range('bl', 'Bottom left', 8, 0, 100), sel('unit', 'Unit', ['px', '%']), check('oval', 'Different up-and-down radii'), range('v1', 'Top left, vertical', 50, 0, 100), range('v2', 'Top right, vertical', 50, 0, 100), range('v3', 'Bottom right, vertical', 50, 0, 100), range('v4', 'Bottom left, vertical', 50, 0, 100)],
    run: v => { const a = [v.tl, v.tr, v.br, v.bl].map(x => `${x}${v.unit}`).join(' '); const value = v.oval ? `${a} / ${[v.v1, v.v2, v.v3, v.v4].map(x => `${x}${v.unit}`).join(' ')}` : a; return show(`border-radius: ${value};`, { style: `width: 220px; height: 150px; background: #26583f; border-radius: ${value}` }); },
  }),
  design('text-shadow-generator', 'type', 'Text shadow generator', 'Soft, hard, glowing or stacked shadows for headings.', {
    fields: [sel('look', 'Style', [['soft', 'One shadow'], ['glow', 'Glow'], ['stack', 'Stacked depth'], ['outline', 'Outline']]), range('x', 'Right', 3, -30, 30), range('y', 'Down', 4, -30, 30), range('blur', 'Blur', 8, 0, 60), color('shadow', 'Shadow colour', '#1a1f1b'), range('opacity', 'Opacity, %', 40, 0, 100), color('ink', 'Text colour', '#26583f')],
    run: v => {
      const c = rgba(v.shadow, v.opacity);
      const value = v.look === 'soft' ? `${v.x}px ${v.y}px ${v.blur}px ${c}` : v.look === 'glow' ? [1, 2, 3].map(k => `0 0 ${v.blur * k}px ${c}`).join(', ') : v.look === 'stack' ? Array.from({ length: 6 }, (_, i) => `${n(v.x * (i + 1) / 3)}px ${n(v.y * (i + 1) / 3)}px 0 ${c}`).join(', ') : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => `${a * Math.max(1, Math.abs(v.x) / 2)}px ${b * Math.max(1, Math.abs(v.x) / 2)}px 0 ${c}`).join(', ');
      return show(`color: ${v.ink};\ntext-shadow: ${value};`, { sample: 'Sorted', style: `font: 700 56px var(--display); color: ${v.ink}; text-shadow: ${value}` });
    },
  }),
  design('glassmorphism-generator', 'layers', 'Frosted glass generator', 'A see-through panel that blurs what is behind it.', {
    fields: [range('blur', 'Blur', 14, 0, 40), range('opacity', 'Tint, %', 22, 0, 90), color('tint', 'Tint colour', '#ffffff'), range('radius', 'Corner radius', 20, 0, 50), range('edge', 'Edge, %', 40, 0, 100)],
    run: v => { const rules = `background: ${rgba(v.tint, v.opacity)};\nbackdrop-filter: blur(${v.blur}px);\n-webkit-backdrop-filter: blur(${v.blur}px);\nborder: 1px solid ${rgba(v.tint, v.edge)};\nborder-radius: ${v.radius}px;\nbox-shadow: 0 10px 30px rgb(0 0 0 / .18);`; return show(rules, { back: 'radial-gradient(circle at 30% 40%, #efa08c 0 18%, transparent 19%), radial-gradient(circle at 68% 60%, #8cc6e0 0 22%, transparent 23%), linear-gradient(135deg, #26583f, #534c9e)', sample: 'Glass', style: `${BOX} color: #fff; font-weight: 700; ${rules.replace(/\n/g, ' ')}` }); },
  }),
  design('neumorphism-generator', 'circle-dot', 'Soft relief (neumorphism) generator', 'Shapes that seem pressed out of the background.', {
    fields: [color('base', 'Background', '#dfe6da'), range('distance', 'Distance', 12, 2, 40), range('blur', 'Blur', 26, 2, 80), range('strength', 'Strength, %', 16, 5, 50), range('radius', 'Corner radius', 28, 0, 100), sel('form', 'Shape', [['out', 'Raised'], ['in', 'Pressed in']])],
    run: v => { const inset = v.form === 'in' ? 'inset ' : ''; const rules = `border-radius: ${v.radius}px;\nbackground: ${v.base};\nbox-shadow: ${inset}${v.distance}px ${v.distance}px ${v.blur}px ${shade(v.base, -v.strength / 100)}, ${inset}${-v.distance}px ${-v.distance}px ${v.blur}px ${shade(v.base, Math.min(1, v.strength * 3 / 100))};`; return show(rules, { back: v.base, style: `${BOX} ${rules.replace(/\n/g, ' ')}`, extra: { after: 'Soft relief gives little contrast. Do not rely on it alone to show that something can be pressed.' } }); },
  }),
  design('neo-brutalism-generator', 'square-stack', 'Bold outline (neo-brutalism) generator', 'Thick borders and hard offset shadows.', {
    fields: [color('fill', 'Fill', '#e2bf70'), color('edge', 'Border and shadow', '#1a1f1b'), range('border', 'Border width', 3, 1, 10), range('offset', 'Shadow offset', 8, 0, 30), range('radius', 'Corner radius', 6, 0, 40)],
    run: v => { const rules = `background: ${v.fill};\ncolor: ${C.readable(C.parseColor(v.fill))};\nborder: ${v.border}px solid ${v.edge};\nborder-radius: ${v.radius}px;\nbox-shadow: ${v.offset}px ${v.offset}px 0 ${v.edge};`; return show(rules, { sample: 'Loud and clear', style: `${BOX} font-weight: 700; ${rules.replace(/\n/g, ' ')}` }); },
  }),
  design('css-button-generator', 'rectangle-horizontal', 'CSS button generator', 'A button with hover and focus states, ready to paste.', {
    fields: [line('label', 'Label', 'Get started'), color('fill', 'Colour', '#26583f'), sel('kind', 'Style', [['solid', 'Filled'], ['outline', 'Outlined'], ['soft', 'Soft']]), range('radius', 'Corner radius', 999, 0, 999), range('padx', 'Side padding', 22, 6, 60), range('pady', 'Top and bottom padding', 11, 2, 30), range('size', 'Text size', 16, 11, 32), check('shadow', 'Shadow')],
    run: v => {
      const fill = v.fill, soft = shade(fill, .82);
      const back = v.kind === 'solid' ? fill : v.kind === 'soft' ? soft : 'transparent', ink = v.kind === 'solid' ? C.readable(C.parseColor(fill)) : shade(fill, -.15);
      const rules = [`padding: ${v.pady}px ${v.padx}px;`, `font: 600 ${v.size}px/1.2 inherit;`, `color: ${ink};`, `background: ${back};`, `border: 2px solid ${v.kind === 'soft' ? soft : fill};`, `border-radius: ${v.radius}px;`, ...(v.shadow ? [`box-shadow: 0 6px 16px ${rgba(fill, 35)};`] : []), 'cursor: pointer;', 'transition: transform .12s, filter .12s;'];
      return show(`.button {\n  ${rules.join('\n  ')}\n}\n.button:hover { filter: brightness(1.08); transform: translateY(-1px); }\n.button:active { transform: translateY(0); }\n.button:focus-visible { outline: 3px solid ${rgba(fill, 55)}; outline-offset: 2px; }`, { sample: v.label, style: rules.join(' ').replace('/1.2 inherit', '/1.2 var(--body)') });
    },
  }),
  design('css-blob-generator', 'cloud', 'Blob shape generator', 'Organic shapes as SVG or a CSS mask.', {
    fields: [range('points', 'Points', 7, 3, 16), range('wobble', 'Irregularity', 35, 0, 70), num('seed', 'Shape number', 12), color('fill', 'Colour', '#26583f')], resultTitle: 'Shape',
    run: v => {
      const d = blob({ points: v.points, wobble: v.wobble, seed: whole(v.seed, 'the shape number', 0, 1e9) });
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="-4 -4 208 208"><path fill="${v.fill}" d="${d}"/></svg>`;
      return { svg, svgName: 'blob.svg', png: 'blob.png', text: `.blob {\n  background: ${v.fill};\n  aspect-ratio: 1;\n  -webkit-mask: url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='-4 -4 208 208'><path d='${d}'/></svg>`)}") center / contain no-repeat;\n  mask: url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='-4 -4 208 208'><path d='${d}'/></svg>`)}") center / contain no-repeat;\n}`, name: 'blob.css', mime: 'text/css' };
    },
  }),
  design('css-noise-generator', 'sparkles', 'CSS grain generator', 'Film-like grain over any colour, with no picture files.', {
    fields: [color('base', 'Colour', '#26583f'), range('frequency', 'Fineness', 80, 10, 150), range('octaves', 'Detail', 3, 1, 6), range('opacity', 'Strength, %', 35, 0, 100)],
    run: v => { const url = noiseUrl(v.frequency / 100, v.octaves, v.opacity / 100); const rules = `background-color: ${v.base};\nbackground-image: ${url};`; return show(rules, { back: v.base, style: `width: 100%; height: 200px; background-color: ${v.base}; background-image: ${url}` }); },
  }),
  design('css-pattern-generator', 'grip', 'CSS pattern generator', 'Stripes, dots, grids and more in a few lines of CSS.', {
    fields: [sel('kind', 'Pattern', Object.entries(PATTERNS).map(([k, [label]]) => [k, label])), color('a', 'Pattern colour', '#26583f'), color('b', 'Background', '#e8eee3'), range('size', 'Size', 28, 8, 120)],
    run: v => { const p = PATTERNS[v.kind][1](v.a, v.b, v.size); const rules = [`background-color: ${p.back};`, `background-image: ${p.image};`, ...(p.size ? [`background-size: ${p.size};`] : []), ...(p.position ? [`background-position: ${p.position};`] : [])]; return show(rules.join('\n'), { back: p.back, style: `width: 100%; height: 200px; ${rules.join(' ')}` }); },
  }),
  design('clamp-generator', 'between-vertical-start', 'CSS clamp() generator', 'A size that grows smoothly between two screen widths.', {
    fields: [sel('property', 'For', ['font-size', 'padding', 'margin', 'gap', 'width']), ...FLUID(16, 24)],
    run: v => { const value = fluid(v); return { ...css(`${v.property}: ${value};`), table: { head: ['Screen', 'Size'], rows: [320, 360, 768, 1024, 1280, 1920].map(w => [`${w}px`, `${fmt(at(v, w), 2)}px`]) } }; },
  }),
  design('responsive-font-calculator', 'a-large-small', 'Responsive type calculator', 'Fluid sizes for a whole set of headings.', {
    fields: [...FLUID(16, 19), sel('smallRatio', 'Step on narrow screens', RATIOS, '1.2'), sel('bigRatio', 'Step on wide screens', RATIOS, '1.25'), num('steps', 'Heading steps', 5)],
    run: v => { fluid(v); const count = whole(v.steps, 'the steps', 1, 9); const names = i => i ? `--step-${i}` : '--step-0'; const rows = Array.from({ length: count + 2 }, (_, k) => k - 1).map(i => { const s = { ...v, min: v.min * Number(v.smallRatio) ** i, max: v.max * Number(v.bigRatio) ** i }; return [i < 0 ? '--step-small' : names(i), s, clampCss(s)]; }); return { ...css(`:root {\n${rows.map(r => `  ${r[0]}: ${r[2]};`).join('\n')}\n}`), table: { head: ['Name', 'Narrow', 'Wide'], rows: rows.map(r => [r[0], `${fmt(r[1].min, 2)}px`, `${fmt(r[1].max, 2)}px`]) } }; },
  }),
  design('type-scale', 'heading', 'Type scale', 'Font sizes that step up by a steady ratio.', {
    fields: [num('base', 'Body size, px', 16), sel('ratio', 'Ratio', RATIOS, '1.25'), num('up', 'Steps up', 5), num('down', 'Steps down', 2), line('sample', 'Sample words', 'Simply sorted', { wide: true })], stack: true,
    run: v => { positive(v.base, 'the body size'); const r = Number(v.ratio), up = whole(v.up, 'the steps up', 0, 10), down = whole(v.down, 'the steps down', 0, 4); const list = Array.from({ length: up + down + 1 }, (_, k) => up - k).map(i => ({ i, px: v.base * r ** i })); return { html: `<body style="margin:16px;font-family:system-ui,sans-serif;color:#1a1f1b">${list.map(s => `<p style="margin:0 0 6px;font-size:${n(s.px)}px;line-height:1.2;white-space:nowrap">${String(v.sample).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])} <small style="font-size:12px;color:#667">${fmt(s.px, 2)}px</small></p>`).join('')}</body>`, ...css(`:root {\n${list.map(s => `  --size-${s.i < 0 ? `small-${-s.i}` : s.i}: ${n(s.px / 16)}rem; /* ${fmt(s.px, 2)}px */`).join('\n')}\n}`) }; },
  }),
  design('spacing-calculator', 'move-horizontal', 'Spacing scale calculator', 'A consistent set of gaps and paddings.', {
    fields: [num('base', 'Base unit, px', 4), sel('kind', 'Growth', [['linear', 'Even steps'], ['double', 'Doubling'], ['mixed', 'Small steps, then bigger']], 'mixed'), num('count', 'How many', 10)],
    run: v => { positive(v.base, 'the base unit'); const count = whole(v.count, 'how many', 2, 20); const mixed = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 128, 160, 192, 224, 256]; const list = Array.from({ length: count }, (_, i) => v.base * (v.kind === 'linear' ? i + 1 : v.kind === 'double' ? 2 ** i : mixed[i])); return { table: { head: ['Step', 'Pixels', 'rem'], rows: list.map((px, i) => [i + 1, fmt(px, 2), n(px / 16)]) }, ...css(`:root {\n${list.map((px, i) => `  --space-${i + 1}: ${n(px / 16)}rem;`).join('\n')}\n}`) }; },
  }),
  textTool('px-to-rem', 'design', 'ruler', 'px, rem and em converter', 'Convert one size or rewrite a whole style sheet.', '.card {\n  padding: 24px 16px;\n  font-size: 14px;\n  border: 1px solid;\n}', (text, v) => {
    positive(v.root, 'the root size');
    let count = 0;
    if (/^\s*-?[\d.]+\s*(px|rem|em)?\s*$/i.test(text)) {
      const m = text.trim().match(/^(-?[\d.]+)\s*(px|rem|em)?$/i), value = Number(m[1]), unit = (m[2] || 'px').toLowerCase(), px = unit === 'px' ? value : value * v.root;
      if (!Number.isFinite(px)) throw new Error('That is not a size.');
      return { rows: [['Pixels', `${n(px)}px`], ['rem', `${n(px / v.root)}rem`], ['em, at that parent size', `${n(px / v.root)}em`], ['Points', `${n(px * .75)}pt`], ['Percent of root', `${n(px / v.root * 100)}%`]] };
    }
    const re = v.way === 'rem' ? /(?<![\w.-])(-?\d*\.?\d+)px\b/g : /(?<![\w.-])(-?\d*\.?\d+)rem\b/g;
    const out = text.replace(re, (whole, value) => { const x = Number(value); if (v.way === 'rem' && v.hair && Math.abs(x) <= 1) return whole; count++; return v.way === 'rem' ? `${n(x / v.root)}rem` : `${n(x * v.root)}px`; });
    return { rows: [['Values rewritten', count]], ...css(out) };
  }, { label: 'A size or some CSS', fields: [num('root', 'Root font size, px', 16), sel('way', 'Rewrite', [['rem', 'px to rem'], ['px', 'rem to px']]), check('hair', 'Leave 1px lines alone', true)] }),
  design('viewport-calculator', 'monitor-smartphone', 'Viewport unit calculator', 'Turn pixels into vw and vh for a given screen.', {
    fields: [num('px', 'Size, px', 320), num('w', 'Screen width, px', 1440), num('h', 'Screen height, px', 900)],
    run: v => { need(v.px, 'the size'); positive(v.w, 'the width'); positive(v.h, 'the height'); return { rows: [['Of the width', `${n(v.px / v.w * 100)}vw`], ['Of the height', `${n(v.px / v.h * 100)}vh`], ['Of the smaller side', `${n(v.px / Math.min(v.w, v.h) * 100)}vmin`], ['Of the larger side', `${n(v.px / Math.max(v.w, v.h) * 100)}vmax`], ['1vw is', `${n(v.w / 100)}px`], ['1vh is', `${n(v.h / 100)}px`]] }; },
  }),
  design('grid-calculator', 'grid-3x3', 'Layout grid calculator', 'Column widths on an 8px rhythm.', {
    fields: [num('width', 'Container width, px', 1200), num('columns', 'Columns', 12), num('gutter', 'Gutter, px', 24), num('margin', 'Side margin, px', 32), num('unit', 'Rhythm, px', 8), num('value', 'Snap a size, px', 45)],
    run: v => { positive(v.width, 'the width'); const columns = whole(v.columns, 'the columns', 1, 48); need(v.gutter, 'the gutter'); need(v.margin, 'the margin'); positive(v.unit, 'the rhythm'); need(v.value, 'the size'); const inner = v.width - v.margin * 2, col = (inner - v.gutter * (columns - 1)) / columns; if (v.gutter < 0 || v.margin < 0 || col <= 0) throw new Error('The gutters and margins leave no room for columns.'); const snap = x => Math.round(x / v.unit) * v.unit; return { rows: [['Column width', `${n(col)}px`], ['Content width', `${n(inner)}px`], [`${fmt(v.value)}px snapped`, `${n(snap(v.value))}px`], ['Column on the rhythm', Math.abs(col - snap(col)) < 1e-9 ? 'Yes' : `No. A container of ${n(snap(col) * columns + v.gutter * (columns - 1) + v.margin * 2)}px would fit exactly`]], table: { head: ['Span', 'Width'], rows: Array.from({ length: columns }, (_, i) => [i + 1, `${n(col * (i + 1) + v.gutter * i)}px`]) }, ...css(`.grid {\n  display: grid;\n  grid-template-columns: repeat(${columns}, minmax(0, 1fr));\n  gap: ${v.gutter}px;\n  max-width: ${v.width}px;\n  margin-inline: auto;\n  padding-inline: ${v.margin}px;\n}`) }; },
  }),
  design('golden-ratio', 'shell', 'Golden ratio calculator', 'Split a length or size things by 1.618.', {
    fields: [num('value', 'Length', 960)],
    run: ({ value }) => { positive(value, 'the length'); return { rows: [['Times 1.618', n(value * PHI)], ['Divided by 1.618', n(value / PHI)], ['Long part of this length', n(value / PHI)], ['Short part of this length', n(value - value / PHI)]], stage: { background: 'background: #e8eee3', style: `display: grid; grid-template-columns: ${n(PHI)}fr 1fr; width: 280px; height: ${n(280 / PHI)}px; border: 2px solid #26583f; background: linear-gradient(90deg, #26583f33 ${n(100 / PHI)}%, #26583f11 0)`, content: '' }, table: { head: ['Step', 'Size'], rows: [3, 2, 1, 0, -1, -2, -3, -4].map(k => [k > 0 ? `+${k}` : k, n(value * PHI ** k)]) } }; },
  }),
];
