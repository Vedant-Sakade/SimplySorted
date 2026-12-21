// Design: vector files, patterns, textures and fonts.
import { tool, textTool, line, num, sel, check, color, range, file, whole, positive, fmt, plural } from './f.js';
import { readXml } from './markup.js';
import { lib } from './lib.js';
import { mulberry } from './design-color.js';
import { el, dropZone, size } from '../ui.js';

const design = (id, icon, name, desc, more) => tool(id, 'design', icon, name, desc, more);
const SVG_ACCEPT = '.svg,image/svg+xml';
const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Drawn in an editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="240" height="160" viewBox="0 0 240 160" inkscape:version="1.3">
  <metadata>editor notes</metadata>
  <g inkscape:label="Layer 1">
    <rect x="10.000000" y="10.000000" width="220" height="140" rx="18" fill="#26583f"/>
    <path d="M 60.123456,100.987654 C 80.5000,40.25 160.00001,40.25 180.75,100.5" stroke="#9fd3b3" stroke-width="10" fill="none"/>
    <g></g>
  </g>
</svg>`;

/* reading SVG */
export function parseSvg(text) {
  if (!text.trim()) throw new Error('Paste or open an SVG file.');
  const nodes = readXml(text), root = nodes.find(n => n.name);
  if (!/^(\w+:)?svg$/.test(root.name)) throw new Error(`This is <${root.name}>, not an SVG drawing.`);
  return { nodes, root };
}
const attrs = node => Object.fromEntries(node.attrs.map(a => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1).slice(1, -1)]));
export const svgSize = root => {
  const a = attrs(root), box = (a.viewBox || '').trim().split(/[\s,]+/).map(Number);
  const length = v => { const m = String(v ?? '').trim().match(/^([\d.]+)\s*(px|pt|pc|mm|cm|in)?$/); return m ? Number(m[1]) * ({ pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[m[2]] || 1) : null; };
  const view = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0 ? box : null;
  let w = length(a.width), h = length(a.height);
  if (view) { if (!w && !h) [w, h] = [view[2], view[3]]; else if (!w) w = h * view[2] / view[3]; else if (!h) h = w * view[3] / view[2]; }
  return { width: w || 300, height: h || 150, viewBox: view };
};
// A drawing shown as a picture needs the namespace and a size of its own.
export const standalone = (text, wide, high) => {
  const { root } = parseSvg(text);
  const has = root.attrs.some(a => a.startsWith('xmlns='));
  return text.replace(/<((?:\w+:)?svg)\b([^>]*?)(\/?)>/, (_, name, rest, end) => {
    if (wide) rest = rest.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/g, '') + ` width="${wide}" height="${high}"`;
    if (wide && !/viewBox/.test(rest)) { const s = svgSize(root); rest += ` viewBox="0 0 ${s.width} ${s.height}"`; }
    return `<${name}${has ? '' : ' xmlns="http://www.w3.org/2000/svg"'}${rest}${end}>`;
  });
};
const walk = (node, visit, depth = 0) => { if (!node.name) return; visit(node, depth); node.children.forEach(c => walk(c, visit, depth + 1)); };

/* making SVG smaller */
const EDITOR = /^(inkscape|sodipodi|sketch|serif|figma|vectornator|adobe|i|x|graph):/;
const NUMERIC = new Set('d points transform viewBox x y x1 y1 x2 y2 cx cy r rx ry width height stroke-width offset fx fy dx dy gradientTransform patternTransform'.split(' '));
export function optimise(text, { decimals = 2, titles = false } = {}) {
  const { nodes } = parseSvg(text);
  const used = new Set();
  const trim = value => value.replace(/-?(\d+\.\d+|\.\d+)(e-?\d+)?/gi, m => { const out = String(Number(Number(m).toFixed(decimals))); return out.replace(/^(-?)0\./, '$1.'); });
  const write = (node, inText) => {
    if (node.raw) return '';
    if (node.text !== undefined) return node.text.startsWith('<![CDATA[') ? node.text : inText ? node.text : node.text.trim();
    if (node.name === 'metadata' || EDITOR.test(node.name) || (!titles && (node.name === 'title' || node.name === 'desc') && !inText)) return '';
    const keepSpace = inText || node.name === 'text' || node.name === 'style' || node.name === 'script';
    const list = node.attrs.map(a => {
      const eq = a.indexOf('='), key = a.slice(0, eq), quoted = a.slice(eq + 1), quote = quoted[0];
      let value = quoted.slice(1, -1);
      if (EDITOR.test(key) || /^xmlns:(inkscape|sodipodi|sketch|serif|figma|vectornator|i|x|graph)$/.test(key) || key === 'data-name') return null;
      if (NUMERIC.has(key)) value = trim(value).replace(/\s+/g, ' ').trim();
      if (key === 'd') value = value.replace(/\s*([A-Za-z,])\s*/g, '$1');
      used.add(key);
      return `${key}=${quote}${value}${quote}`;
    }).filter(Boolean);
    // Blank text between the tags of a <text> element is part of the writing.
    const inside = node.children.map(c => write(c, keepSpace)).join('');
    if (!inside && (node.name === 'g' || node.name === 'defs') && !list.some(a => a.startsWith('id='))) return '';
    const open = `<${[node.name, ...list].join(' ')}`;
    return inside ? `${open}>${inside}</${node.name}>` : `${open}/>`;
  };
  return nodes.map(n => write(n, false)).join('');
}

export function inspect(text) {
  const { root } = parseSvg(text), dim = svgSize(root), counts = new Map(), colours = new Map(), ids = [], warnings = [];
  let elements = 0, depth = 0, pathLength = 0;
  walk(root, (node, d) => {
    elements++; depth = Math.max(depth, d); counts.set(node.name, (counts.get(node.name) || 0) + 1);
    if (/(^|:)script$/.test(node.name)) warnings.push('Contains a script. Do not open it directly in a browser unless you trust it.');
    if (/foreignObject$/.test(node.name)) warnings.push('Contains HTML inside a foreignObject.');
    for (const [k, v] of Object.entries(attrs(node))) {
      if (k === 'id') ids.push(v);
      if (k === 'd') pathLength += v.length;
      if (/^on/i.test(k)) warnings.push(`Has an ${k} event handler.`);
      if (/(^|:)href$/.test(k) && /^\s*(https?:)?\/\//i.test(v)) warnings.push(`Loads something from outside: ${v.slice(0, 80)}`);
      const found = k === 'fill' || k === 'stroke' || k === 'stop-color' ? [v] : k === 'style' ? [...v.matchAll(/(?:fill|stroke|stop-color)\s*:\s*([^;]+)/g)].map(m => m[1]) : [];
      for (const c of found.map(c => c.trim().toLowerCase())) if (c && c !== 'none' && !c.startsWith('url(')) colours.set(c, (colours.get(c) || 0) + 1);
    }
  });
  return { dim, elements, depth, pathLength, ids, counts: [...counts].sort((a, b) => b[1] - a[1]), colours: [...colours].sort((a, b) => b[1] - a[1]), warnings: [...new Set(warnings)] };
}

const utf8Length = s => new TextEncoder().encode(s).length;

async function toPng(v) {
  const { rasterise } = await import('../tools/run.js');
  const out = [];
  for (const source of v.files) {
    const text = await source.text();
    const dim = svgSize(parseSvg(text).root);
    const wide = v.by === 'width' ? whole(v.width, 'the width', 1, 10000) : Math.max(1, Math.round(dim.width * positive(v.scale, 'the scale')));
    const high = Math.max(1, Math.round(wide * dim.height / dim.width));
    if (wide > 10000 || high > 10000) throw new Error('That would be more than 10,000 pixels on a side.');
    const url = URL.createObjectURL(new Blob([standalone(text, wide, high)], { type: 'image/svg+xml' }));
    try { out.push({ name: source.name.replace(/\.svg$/i, '') + '.png', blob: await rasterise(url), note: `${wide} × ${high}` }); }
    catch { throw new Error(`${source.name} could not be drawn.`); }
    finally { URL.revokeObjectURL(url); }
  }
  return { files: out, zipName: 'svg-pictures.zip' };
}

/* repeating vector patterns */
export const SHAPES = {
  dots: ['Dots', s => ({ w: s, h: s, body: c => `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 6}" fill="${c}"/>` })],
  plus: ['Plus signs', s => ({ w: s, h: s, body: (c, t) => `<path d="M${s / 2} ${s * .25}V${s * .75}M${s * .25} ${s / 2}H${s * .75}" stroke="${c}" stroke-width="${t}" stroke-linecap="round" fill="none"/>` })],
  grid: ['Grid', s => ({ w: s, h: s, body: (c, t) => `<path d="M${s} 0H0V${s}" stroke="${c}" stroke-width="${t}" fill="none"/>` })],
  diagonal: ['Diagonal lines', s => ({ w: s, h: s, body: (c, t) => `<path d="M0 ${s}L${s} 0M${-s / 4} ${s / 4}L${s / 4} ${-s / 4}M${s * .75} ${s * 1.25}L${s * 1.25} ${s * .75}" stroke="${c}" stroke-width="${t}" fill="none"/>` })],
  triangles: ['Triangles', s => ({ w: s, h: s, body: c => `<path d="M${s / 2} ${s * .2}L${s * .8} ${s * .75}H${s * .2}Z" fill="${c}"/>` })],
  waves: ['Waves', s => ({ w: s * 2, h: s, body: (c, t) => `<path d="M0 ${s / 2}Q${s / 2} 0 ${s} ${s / 2}T${s * 2} ${s / 2}" stroke="${c}" stroke-width="${t}" fill="none"/>` })],
  hexagons: ['Honeycomb', s => { const h = +(s * Math.sqrt(3)).toFixed(3); return { w: s * 3, h, body: (c, t) => `<path d="M${s / 2} 0L${s * 1.5} 0L${s * 2} ${h / 2}L${s * 1.5} ${h}L${s / 2} ${h}L0 ${h / 2}ZM${s * 2} ${h / 2}H${s * 3}" stroke="${c}" stroke-width="${t}" fill="none"/>` }; }],
  circles: ['Overlapping rings', s => ({ w: s, h: s, body: (c, t) => `${[[0, 0], [s, 0], [0, s], [s, s], [s / 2, s / 2]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${s / 2}" stroke="${c}" stroke-width="${t}" fill="none"/>`).join('')}` })],
};
export const patternSvg = v => {
  const tile = SHAPES[v.shape][1](v.size);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${v.w}" height="${v.h}"><defs><pattern id="p" width="${tile.w}" height="${tile.h}" patternUnits="userSpaceOnUse" patternTransform="rotate(${v.angle})">${tile.body(v.ink, v.stroke)}</pattern></defs><rect width="100%" height="100%" fill="${v.paper}"/><rect width="100%" height="100%" fill="url(#p)"/></svg>`;
};

function noise(v) {
  const w = whole(v.w, 'the width', 8, 4096), h = whole(v.h, 'the height', 8, 4096), grain = whole(v.grain, 'the grain size', 1, 32);
  const r = mulberry(whole(v.seed, 'the pattern number', 0, 1e9));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d'), small = document.createElement('canvas'); small.width = Math.ceil(w / grain); small.height = Math.ceil(h / grain);
  const sg = small.getContext('2d'), image = sg.createImageData(small.width, small.height), base = [1, 3, 5].map(i => parseInt(v.base.slice(i, i + 2), 16)), strength = v.strength / 100 * 255;
  for (let i = 0; i < image.data.length; i += 4) {
    const one = r() - .5;
    for (let k = 0; k < 3; k++) image.data[i + k] = base[k] + (v.colour ? r() - .5 : one) * strength;
    image.data[i + 3] = 255;
  }
  sg.putImageData(image, 0, 0);
  g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, small.width * grain, small.height * grain);
  return { canvas, name: 'noise.png' };
}

/* fonts */
const NAMES = { 0: 'Copyright', 1: 'Family', 2: 'Style', 4: 'Full name', 5: 'Version', 6: 'PostScript name', 8: 'Maker', 9: 'Designer', 13: 'Licence', 14: 'Licence address' };
export async function readFont(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(...bytes.subarray(at, at + 4));
  const kind = tag(0);
  if (kind === 'wOF2') return { format: 'WOFF2', names: {}, tables: [], limited: true };
  const tables = new Map();
  let format;
  if (kind === 'wOFF') {
    format = 'WOFF';
    const { unzlibSync } = await lib('fflate');
    for (let i = 0; i < view.getUint16(12); i++) { const at = 44 + i * 20, offset = view.getUint32(at + 4), packed = view.getUint32(at + 8), full = view.getUint32(at + 12); if (full > 2e7) throw new Error('That font has an impossibly large table.'); const data = bytes.subarray(offset, offset + packed); tables.set(tag(at), packed < full ? unzlibSync(data) : data); }
  } else {
    let start = 0;
    if (kind === 'ttcf') start = view.getUint32(12);
    const first = view.getUint32(start);
    if (first !== 0x00010000 && tag(start) !== 'OTTO' && tag(start) !== 'true') throw new Error('This is not a TrueType, OpenType or WOFF font.');
    format = kind === 'ttcf' ? 'Font collection (first face shown)' : tag(start) === 'OTTO' ? 'OpenType (CFF)' : 'TrueType';
    for (let i = 0; i < view.getUint16(start + 4); i++) { const at = start + 12 + i * 16; tables.set(tag(at), bytes.subarray(view.getUint32(at + 8), view.getUint32(at + 8) + view.getUint32(at + 12))); }
  }
  const table = key => { const t = tables.get(key); return t && new DataView(t.buffer, t.byteOffset, t.byteLength); };
  const names = {}, name = table('name');
  if (name) {
    const count = name.getUint16(2), strings = name.getUint16(4), data = tables.get('name');
    for (let i = 0; i < count; i++) {
      const at = 6 + i * 12, platform = name.getUint16(at), language = name.getUint16(at + 4), id = name.getUint16(at + 6), length = name.getUint16(at + 8), offset = strings + name.getUint16(at + 10);
      if (!NAMES[id]) continue;
      const raw = data.subarray(offset, offset + length);
      const text = platform === 1 ? String.fromCharCode(...raw) : new TextDecoder('utf-16be').decode(raw);
      // English Windows names win over any other copy.
      if (!names[NAMES[id]] || (platform === 3 && language === 0x409)) names[NAMES[id]] = text;
    }
  }
  const maxp = table('maxp'), head = table('head'), os2 = table('OS/2');
  return { format, names, tables: [...tables.keys()].sort(), glyphs: maxp?.getUint16(4), unitsPerEm: head?.getUint16(18), weight: os2?.getUint16(4), variable: tables.has('fvar') };
}

const loadFace = async (source, n) => {
  const family = `Loaded ${n}`;
  const face = new FontFace(family, await source.arrayBuffer());
  await face.load(); document.fonts.add(face);
  return family;
};
const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc';

function fontPreview(root) {
  const list = el('div', { class: 'work stack' }), status = el('p', { class: 'status', role: 'status' });
  const sample = el('textarea', { class: 'input short', rows: 2, 'data-id': 'sample' }); sample.value = 'Sphinx of black quartz, judge my vow. 0123456789';
  const slider = el('input', { type: 'range', min: 10, max: 120, value: 40, 'data-id': 'size' });
  const shown = [];
  const apply = () => { for (const node of shown) { node.textContent = sample.value || ' '; node.style.fontSize = `${slider.value}px`; } };
  sample.addEventListener('input', apply); slider.addEventListener('input', apply);
  let n = 0;
  const zone = dropZone(root, { title: 'Drop font files', multiple: true, accept: FONT_ACCEPT, onFiles: async files => {
    status.textContent = ''; delete status.dataset.error;
    for (const source of files) {
      try {
        const info = await readFont(new Uint8Array(await source.arrayBuffer())), family = await loadFace(source, `view ${++n}`);
        const line = el('p', { class: 'font-sample' }); line.style.fontFamily = `"${family}"`; shown.push(line);
        const glyphs = el('p', { class: 'font-sample font-glyphs' }, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?&@#%$€£₹ “”‘’ ()[]{} ÀÉÎÕÜ àéîõü ß'); glyphs.style.fontFamily = `"${family}"`;
        const rows = [['File', `${source.name} (${size(source.size)})`], ['Format', info.format], ...Object.entries(info.names), ...(info.glyphs ? [['Glyphs', info.glyphs]] : []), ...(info.unitsPerEm ? [['Units per em', info.unitsPerEm]] : []), ...(info.weight ? [['Weight', info.weight]] : []), ...(info.tables.length ? [['Variable font', info.variable ? 'Yes' : 'No'], ['Tables', info.tables.join(' ')]] : [])];
        list.prepend(el('section', { class: 'box' }, el('h2', {}, info.names['Full name'] || source.name), line, glyphs, info.limited ? el('p', { class: 'hint' }, 'WOFF2 packs its details in a way this page does not unpack, so only the preview is shown.') : null,
          el('details', {}, el('summary', {}, 'Details'), el('dl', { class: 'stats' }, ...rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v).slice(0, 600))))))));
        apply();
      } catch (error) { status.textContent = `${source.name}: ${error.message || 'could not be read as a font.'}`; status.dataset.error = ''; }
    }
  } });
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, zone, status, el('label', { class: 'field' }, el('span', {}, 'Sample text'), sample), el('label', { class: 'field' }, el('span', {}, 'Size'), slider)), list));
}

const STACKS = [['Bricolage', 'Bricolage Grotesque'], ['Figtree', 'Figtree'], ['JetBrains', 'JetBrains Mono'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'], ['system-ui, sans-serif', 'System interface'], ['Verdana, sans-serif', 'Verdana'], ['"Trebuchet MS", sans-serif', 'Trebuchet'], ['"Courier New", monospace', 'Courier New']];
const PAIRS = [['Editorial', 'Georgia, serif', 'system-ui, sans-serif'], ['Modern', 'Bricolage', 'Figtree'], ['Classic', '"Times New Roman", serif', 'Georgia, serif'], ['Friendly', '"Trebuchet MS", sans-serif', 'Verdana, sans-serif'], ['Technical', 'JetBrains', 'Figtree']];
function fontPairing(root) {
  const s = { head: 'Bricolage', body: 'Figtree', weight: '700', size: 17, ratio: 1.333, leading: 1.55 };
  const heading = el('select', { class: 'input', 'data-id': 'head' }), body = el('select', { class: 'input', 'data-id': 'body' });
  for (const node of [heading, body]) node.append(...STACKS.map(([v, t]) => el('option', { value: v }, t)));
  const number = (id, min, max, step) => el('input', { type: 'range', min, max, step, 'data-id': id, value: s[id] });
  const weight = number('weight', 400, 800, 100), sizeField = number('size', 10, 32, 1), ratio = number('ratio', 1, 2, .001), leading = number('leading', 1, 2.2, .05);
  const h1 = el('h2', {}, 'Small jobs, simply sorted'), h2 = el('h3', {}, 'A second heading'), p = el('p', {}, 'Good pairs differ enough to be told apart and agree enough to sit together. Read a full paragraph before deciding: the body face has to stay comfortable long after the heading has made its point.');
  const view = el('div', { class: 'type-preview', contenteditable: 'true', spellcheck: 'false' }, h1, h2, p);
  const code = el('textarea', { class: 'input mono', readonly: true, rows: 8, 'data-output': true, 'aria-label': 'CSS' });
  const own = new Map();
  const name = v => STACKS.find(x => x[0] === v)?.[1] || v;
  const draw = () => {
    Object.assign(s, { head: heading.value, body: body.value, weight: weight.value, size: Number(sizeField.value) || 17, ratio: Number(ratio.value) || 1.333, leading: Number(leading.value) || 1.55 });
    view.style.cssText = `font-family: ${s.body}; font-size: ${s.size}px; line-height: ${s.leading}`;
    h1.style.cssText = `font-family: ${s.head}; font-weight: ${s.weight}; font-size: ${s.ratio ** 3}em`; h2.style.cssText = `font-family: ${s.head}; font-weight: ${s.weight}; font-size: ${s.ratio}em`;
    const stem = file => file.replace(/\.[^.]*$/, '').replace(/["\\]/g, '');
    const written = v => own.has(v) ? `"${stem(own.get(v))}", sans-serif` : v.includes(',') ? v : `"${name(v)}", sans-serif`;
    const faces = [...new Set([s.head, s.body])].filter(v => own.has(v)).map(v => `@font-face {\n  font-family: "${stem(own.get(v))}";\n  src: url("${own.get(v).replace(/"/g, '%22')}");\n}\n`).join('');
    code.value = `${faces}body {\n  font-family: ${written(s.body)};\n  font-size: ${s.size}px;\n  line-height: ${s.leading};\n}\nh1, h2, h3 {\n  font-family: ${written(s.head)};\n  font-weight: ${s.weight};\n}\nh1 { font-size: ${(s.ratio ** 3).toFixed(3)}em; }\nh2 { font-size: ${(s.ratio ** 2).toFixed(3)}em; }\nh3 { font-size: ${s.ratio.toFixed(3)}em; }`;
  };
  const set = (h, b) => { heading.value = h; body.value = b; draw(); };
  let n = 0;
  const zone = dropZone(root, { title: 'Add your own fonts (optional)', multiple: true, accept: FONT_ACCEPT, onFiles: async files => {
    for (const source of files) {
      try { const family = `"${await loadFace(source, `pair ${++n}`)}"`; own.set(family, source.name); for (const node of [heading, body]) node.append(el('option', { value: family }, source.name)); (n % 2 ? heading : body).value = family; draw(); }
      catch { alert(`${source.name} could not be read as a font.`); }
    }
  } });
  for (const node of [heading, body, weight, sizeField, ratio, leading]) node.addEventListener('input', draw);
  heading.value = s.head; body.value = s.body;
  const label = (text, node) => {
    if (node.type !== 'range') return el('label', { class: 'field' }, el('span', {}, text), node);
    const shown = el('output', {}, node.value);
    node.addEventListener('input', () => { shown.textContent = node.value; });
    return el('label', { class: 'field' }, el('span', {}, text), el('span', { class: 'range' }, node, shown));
  };
  root.append(el('div', { class: 'work' }, el('section', { class: 'box' }, el('div', { class: 'row' }, ...PAIRS.map(([t, h, b]) => el('button', { class: 'button button-small', type: 'button', onclick: () => set(h, b) }, t))), el('div', { class: 'options' }, label('Heading font', heading), label('Body font', body), label('Heading weight', weight), label('Body size, px', sizeField), label('Heading step', ratio), label('Line height', leading)), zone, code), el('section', { class: 'box', 'aria-label': 'Preview' }, view, el('p', { class: 'hint' }, 'You can click into the preview and type your own words. Fonts you add stay on this device.'))));
  draw();
}

export default [
  design('svg-tools', 'eye', 'SVG viewer', 'Open an SVG, check how it looks and save it as PNG.', {
    fields: [file('files', 'Drop an SVG file', SVG_ACCEPT, { optional: true }), { type: 'area', id: 'text', label: 'or paste the code', value: SAMPLE, rows: 8 }, num('zoom', 'PNG width, px', 960)], accept: SVG_ACCEPT, resultTitle: 'Drawing',
    run: async v => { const text = v.files ? await v.files.text() : v.text; const dim = svgSize(parseSvg(text).root), wide = whole(v.zoom, 'the width', 1, 8000); return { svg: standalone(text, wide, Math.max(1, Math.round(wide * dim.height / dim.width))), svgName: v.files?.name || 'drawing.svg', png: (v.files?.name || 'drawing.svg').replace(/\.svg$/i, '') + '.png', rows: [['Own size', `${fmt(dim.width, 2)} × ${fmt(dim.height, 2)}`], ['viewBox', dim.viewBox ? dim.viewBox.join(' ') : 'none'], ['File size', size(utf8Length(text))]] }; },
  }),
  textTool('svg-optimizer', 'design', 'zap', 'SVG optimizer', 'Strip editor leftovers and long decimals to shrink an SVG.', SAMPLE, (text, v) => {
    const out = optimise(text, { decimals: whole(v.decimals, 'the decimals', 0, 6), titles: v.titles }), before = utf8Length(text), after = utf8Length(out);
    return { rows: [['Before', size(before)], ['After', size(after)], ['Saved', `${fmt(Math.max(0, (1 - after / before) * 100), 1)}%`]], svg: standalone(out), svgName: 'optimised.svg', text: out, name: 'optimised.svg', mime: 'image/svg+xml', after: 'Compare the preview with the original. Fewer decimals can shift very small or very detailed drawings.' };
  }, { label: 'SVG code', accept: SVG_ACCEPT, fields: [num('decimals', 'Decimals to keep', 2), check('titles', 'Keep titles and descriptions', true)] }),
  design('svg-to-png', 'image-down', 'SVG to PNG', 'Turn vector drawings into sharp PNG pictures.', {
    fields: [file('files', 'Drop SVG files', SVG_ACCEPT, { multiple: true }), sel('by', 'Size by', [['scale', 'Scale'], ['width', 'Width in pixels']]), num('scale', 'Scale', 2), num('width', 'Width, px', 1024)], button: 'Make PNG', manual: true, browserOnly: true, accept: SVG_ACCEPT, run: toPng,
  }),
  textTool('svg-inspector', 'design', 'search-code', 'SVG inspector', 'Count the elements, list the colours and spot risky parts.', SAMPLE, text => {
    const r = inspect(text);
    return { rows: [['Size', `${fmt(r.dim.width, 2)} × ${fmt(r.dim.height, 2)}`], ['viewBox', r.dim.viewBox?.join(' ') || 'none'], ['Elements', r.elements], ['Deepest nesting', r.depth], ['Path data', plural(r.pathLength, 'character')], ['IDs', r.ids.slice(0, 30).join(', ') || 'none'], ['Colours', r.colours.map(([c, k]) => `${c} (${k})`).slice(0, 30).join(', ') || 'none']], swatches: r.colours.map(c => c[0]).filter(c => /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\))$/.test(c)).slice(0, 24), table: { head: ['Element', 'Count'], rows: r.counts, name: 'elements.csv' }, note: r.warnings.length ? r.warnings.join(' ') : undefined };
  }, { label: 'SVG code', accept: SVG_ACCEPT }),
  design('pattern-generator', 'shapes', 'SVG pattern generator', 'Seamless vector patterns you can scale to any size.', {
    fields: [sel('shape', 'Pattern', Object.entries(SHAPES).map(([k, [t]]) => [k, t])), color('ink', 'Pattern', '#26583f'), color('paper', 'Background', '#e8eee3'), range('size', 'Tile size', 32, 8, 120), range('stroke', 'Line width', 2, .5, 12, .5), range('angle', 'Rotate', 0, 0, 180), num('w', 'Width', 1200), num('h', 'Height', 800)], resultTitle: 'Pattern',
    run: v => { whole(v.w, 'the width', 16, 8000); whole(v.h, 'the height', 16, 8000); const svg = patternSvg(v); return { svg, svgName: 'pattern.svg', png: 'pattern.png' }; },
  }),
  design('noise-texture-generator', 'tv-minimal', 'Noise texture generator', 'Grain textures as PNG, in grey or colour.', {
    fields: [color('base', 'Base colour', '#808080'), range('strength', 'Strength, %', 45, 0, 100), range('grain', 'Grain size, px', 1, 1, 16), check('colour', 'Coloured grain'), num('w', 'Width', 512), num('h', 'Height', 512), num('seed', 'Pattern number', 5)], browserOnly: true, resultTitle: 'Texture', run: noise,
  }),
  design('font-inspector', 'case-sensitive', 'Font preview', 'Try font files and read the details stored inside them.', { mount: fontPreview, accept: FONT_ACCEPT }),
  design('font-pairing', 'whole-word', 'Font pairing', 'Put a heading face and a body face side by side.', { mount: fontPairing, accept: FONT_ACCEPT }),
];
