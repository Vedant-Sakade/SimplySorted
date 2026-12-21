// Developer tools: formatters, data shapes, SQL, made-up test data and playgrounds.
import { tool, textTool, area, line, num, range, sel, check, whole, pick, randomBelow, lines } from './f.js';
import * as C from './csv.js';
import { lib } from './lib.js';
import { readXml, writeXml, formatHtml, minifyHtml, formatCss, minifyCss, minifySql } from './markup.js';
import { uuid4 } from './dev-encode.js';

const code = (id, icon, name, desc, sample, run, more) => textTool(id, 'developer', icon, name, desc, sample, run, more);
const dev = (id, icon, name, desc, more) => tool(id, 'developer', icon, name, desc, more);
const INDENT = sel('indent', 'Indent', [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']]);
const gap = indent => indent === 'tab' ? '\t' : ' '.repeat(Number(indent));
const pretty = (v, indent) => JSON.stringify(v, null, indent === 'tab' ? '\t' : Number(indent));
const json = (text, name = 'data.json') => ({ text, name, mime: 'application/json' });
const saved = (before, after) => [['Before', `${before.length.toLocaleString('en-US')} characters`], ['After', `${after.length.toLocaleString('en-US')} characters`], ['Smaller by', before.length ? `${Math.max(0, (1 - after.length / before.length) * 100).toFixed(1)}%` : '0%']];

const YAML = 'name: Simply Sorted\ntags: [small, local]\nowner:\n  id: 7\n  active: true\nsteps:\n  - open\n  - sort\n';
async function readYaml(text) {
  const yaml = await lib('yaml');
  try { const all = []; yaml.loadAll(text, d => all.push(d)); return { yaml, docs: all }; }
  catch (e) { throw new Error(e.mark ? `Line ${e.mark.line + 1}, column ${e.mark.column + 1}: ${e.reason}.` : e.message); }
}

/* JSON to TypeScript */
export function toTypes(value, rootName = 'Root') {
  const done = [], names = new Set();
  const named = base => { const clean = (base.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c || '').toUpperCase()).replace(/^(.)/, c => c.toUpperCase()).replace(/^(\d)/, 'T$1')) || 'Item'; let n = clean, i = 2; while (names.has(n)) n = clean + i++; names.add(n); return n; };
  const type = (values, hint) => {
    const kinds = new Set();
    const objects = values.filter(v => v && typeof v === 'object' && !Array.isArray(v));
    const arrays = values.filter(Array.isArray);
    for (const v of values) if (v === null) kinds.add('null'); else if (typeof v !== 'object') kinds.add(typeof v);
    if (arrays.length) { const items = arrays.flat(1); const inner = items.length ? type(items, hint.replace(/s$/, '')) : 'unknown'; kinds.add(inner.includes(' | ') ? `(${inner})[]` : `${inner}[]`); }
    if (objects.length) {
      const keys = [...new Set(objects.flatMap(Object.keys))];
      if (!keys.length) kinds.add('Record<string, unknown>');
      else {
        const name = named(hint), slot = done.push('') - 1;
        done[slot] = `interface ${name} {\n${keys.map(k => { const having = objects.filter(o => Object.hasOwn(o, k)); return `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}${having.length < objects.length ? '?' : ''}: ${type(having.map(o => o[k]), k)};`; }).join('\n')}\n}`;
        kinds.add(name);
      }
    }
    return [...kinds].join(' | ') || 'unknown';
  };
  const rootClean = named(rootName);
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) { names.delete(rootClean); type([value], rootClean); }
  else { const t = type([value], `${rootClean}Item`); done.unshift(`type ${rootClean} = ${t};`); }
  return done.map(d => `export ${d}`).join('\n\n') + '\n';
}

/* JSONPath, the common parts, without running any code from the query */
export function query(data, path) {
  const src = path.trim().replace(/^\$/, '');
  let at = 0, found = [{ value: data, path: '$' }];
  const step = /^(?:(\.\.)?(?:\.?([A-Za-z_$\u0080-￿][\w$\u0080-￿-]*|\*)|\[\s*(\*|-?\d+|-?\d*:-?\d*|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\?\([^\]]*\))(?:\s*,\s*[^\]]+)?\s*\]))/;
  const children = n => n.value && typeof n.value === 'object' ? Object.keys(n.value).map(k => child(n, Array.isArray(n.value) ? Number(k) : k)) : [];
  const child = (n, k) => ({ value: n.value[k], path: `${n.path}${typeof k === 'number' ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`}` });
  const deep = n => [n, ...children(n).flatMap(deep)];
  const has = (n, k) => n.value && typeof n.value === 'object' && Object.hasOwn(n.value, k);
  const literal = s => { const t = s.trim(); if (/^'.*'$/.test(t)) return t.slice(1, -1); try { return JSON.parse(t); } catch { throw new Error(`Cannot compare with ${t}.`); } };
  while (at < src.length) {
    const m = src.slice(at).match(step);
    if (!m) throw new Error(`The path stops making sense at “${src.slice(at)}”.`);
    at += m[0].length;
    if (m[1]) found = found.flatMap(deep);
    const key = m[2] ?? m[3];
    if (key === '*') found = found.flatMap(children);
    else if (m[2] !== undefined) found = found.filter(n => has(n, key)).map(n => child(n, key));
    else if (key.startsWith('?(')) {
      const f = key.match(/^\?\(\s*@((?:\.[\w$-]+)*)\s*(?:(==|!=|<=|>=|<|>)\s*(.+?))?\s*\)$/);
      if (!f) throw new Error('Filters look like ?(@.price < 10) or ?(@.tag).');
      const keys = f[1].split('.').filter(Boolean);
      found = found.flatMap(children).filter(n => {
        let v = n.value; for (const k of keys) { if (!v || typeof v !== 'object' || !Object.hasOwn(v, k)) return false; v = v[k]; }
        if (!f[2]) return true;
        const w = literal(f[3]);
        return { '==': v === w, '!=': v !== w, '<': v < w, '>': v > w, '<=': v <= w, '>=': v >= w }[f[2]];
      });
    } else if (/^['"]/.test(key)) { const name = key.slice(1, -1).replace(/\\(.)/g, '$1'); found = found.filter(n => has(n, name)).map(n => child(n, name)); }
    else if (key.includes(':')) { const [a, b] = key.split(':'); found = found.flatMap(n => Array.isArray(n.value) ? children(n).slice(a === '' ? 0 : Number(a), b === '' ? undefined : Number(b)) : []); }
    else { const i = Number(key); found = found.flatMap(n => { if (!Array.isArray(n.value)) return []; const k = i < 0 ? n.value.length + i : i; return k >= 0 && k < n.value.length ? [child(n, k)] : []; }); }
    if (found.length > 20000) throw new Error('That matches more than 20,000 values. Narrow the path.');
  }
  return found;
}

/* SQL */
const sqlName = (s, style) => { const clean = s.trim().replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'column'; return style === 'mysql' ? `\`${clean}\`` : style === 'none' ? clean : `"${clean}"`; };
export const sqlValue = (v, style) => {
  if (v === null || v === undefined || v === '') return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return style === 'none' || style === 'mysql' ? (v ? '1' : '0') : v ? 'TRUE' : 'FALSE';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${(style === 'mysql' ? s.replace(/\\/g, '\\\\') : s).replace(/'/g, "''")}'`;
};
export function inserts(tableName, head, body, { style = 'standard', batch = false, create = false } = {}) {
  if (!tableName.trim()) throw new Error('Name the table.');
  const table = tableName.trim().split('.').map(p => sqlName(p, style)).join('.');
  const columns = head.map(h => sqlName(h, style));
  const rows = body.map(r => `(${r.map(v => sqlValue(v, style)).join(', ')})`);
  const out = [];
  if (create) out.push(`CREATE TABLE ${table} (\n${columns.map((c, i) => { const values = body.map(r => r[i]).filter(v => v !== '' && v !== null); const kind = values.length && values.every(v => typeof v === 'number') ? values.every(Number.isInteger) ? 'INTEGER' : 'DECIMAL(18, 6)' : values.length && values.every(v => typeof v === 'boolean') ? 'BOOLEAN' : 'TEXT'; return `  ${c} ${kind}`; }).join(',\n')}\n);\n`);
  const lead = `INSERT INTO ${table} (${columns.join(', ')}) VALUES`;
  if (batch) for (let i = 0; i < rows.length; i += 500) out.push(`${lead}\n  ${rows.slice(i, i + 500).join(',\n  ')};`);
  else out.push(...rows.map(r => `${lead} ${r};`));
  return out.join('\n');
}
const STYLE = sel('style', 'Database style', [['standard', 'PostgreSQL and standard'], ['mysql', 'MySQL'], ['none', 'Plain names (SQLite)']]);
const sqlOptions = [line('table', 'Table name', 'people'), STYLE, check('batch', 'One statement for many rows', true), check('create', 'Add CREATE TABLE')];

/* made-up data */
const FIRST = 'Asha Ben Chloe Dev Elena Farid Grace Hiro Ines Jonas Kavya Liam Meera Nikhil Olivia Pablo Quinn Rosa Sam Tara Usha Victor Wen Ximena Yusuf Zoe'.split(' ');
const LAST = 'Rao King Martin Shah Rossi Haddad Okafor Tanaka Silva Weber Iyer Walsh Nair Joshi Brown Garcia Lee Moreno Fischer Khan Patel Novak Lin Cruz Demir Park'.split(' ');
const CITY = ['Pune', 'Leeds', 'Lyon', 'Austin', 'Kyoto', 'Porto', 'Nairobi', 'Oslo', 'Quito', 'Perth', 'Turin', 'Tampere'];
const COUNTRY = ['India', 'United Kingdom', 'France', 'United States', 'Japan', 'Portugal', 'Kenya', 'Norway', 'Ecuador', 'Australia', 'Italy', 'Finland'];
const WORD = 'amber bridge cedar delta ember field harbor island jade kettle lantern meadow north orchard pebble quartz river summit thistle umber valley willow'.split(' ');
const between = (a, b) => a + randomBelow(b - a + 1);
const day = () => new Date(Date.UTC(2020, 0, 1) + randomBelow(2500) * 86400000).toISOString().slice(0, 10);
export const MOCK = {
  id: (i) => i + 1, uuid: () => uuid4(),
  first_name: () => pick(FIRST), last_name: () => pick(LAST), name: () => `${pick(FIRST)} ${pick(LAST)}`,
  email: i => `${pick(FIRST)}.${pick(LAST)}${i + 1}@example.com`.toLowerCase(),
  username: i => `${pick(WORD)}_${pick(FIRST).toLowerCase()}${i + 1}`,
  phone: () => `+1 555 01${String(randomBelow(100)).padStart(2, '0')}`,
  company: () => `${pick(WORD).replace(/^./, c => c.toUpperCase())} ${pick(['Labs', 'Works', 'Studio', 'Trading', 'Foods', 'Systems'])}`,
  city: () => pick(CITY), country: () => pick(COUNTRY), street: () => `${between(1, 400)} ${pick(WORD).replace(/^./, c => c.toUpperCase())} ${pick(['Road', 'Street', 'Lane', 'Avenue'])}`,
  age: () => between(18, 75), number: () => between(0, 10000), price: () => between(99, 99999) / 100, boolean: () => randomBelow(2) === 1,
  date: day, word: () => pick(WORD), sentence: () => { const s = Array.from({ length: between(5, 10) }, () => pick(WORD)).join(' '); return `${s[0].toUpperCase()}${s.slice(1)}.`; },
  colour: () => `#${randomBelow(16777216).toString(16).padStart(6, '0')}`, ip: () => `192.0.2.${between(1, 254)}`, url: () => `https://example.com/${pick(WORD)}`,
};
export function columnsFrom(spec) {
  const list = lines(spec).flatMap(l => l.split(',')).map(s => s.trim()).filter(Boolean).map(entry => {
    const [name, kind] = entry.split(':').map(x => x.trim());
    const type = (kind || name).toLowerCase().replace(/[ -]/g, '_');
    if (!Object.hasOwn(MOCK, type)) throw new Error(`I cannot make “${kind || name}”. Choose from: ${Object.keys(MOCK).join(', ')}.`);
    return [name, type];
  });
  if (!list.length) throw new Error('List at least one column.');
  return list;
}
export function mock(spec, count) {
  whole(count, 'the number of rows', 1, 10000);
  const cols = columnsFrom(spec);
  return { head: cols.map(c => c[0]), body: Array.from({ length: count }, (_, i) => cols.map(c => MOCK[c[1]](i))) };
}
const SPEC = 'id, name, email, city, age, joined:date';
const mockFields = [area('spec', 'Columns', SPEC, { rows: 3 }), num('count', 'Rows', 10)];
const mockHelp = `Write name:kind, or just the kind. Kinds: ${Object.keys(MOCK).join(', ')}. Names and addresses are made up.`;

/* playgrounds */
function runScript(source, limit = 4000) {
  return new Promise((resolve, reject) => {
    const prelude = `const out=[];const show=v=>{if(typeof v==='string')return v;if(v instanceof Error)return v.name+': '+v.message;try{const s=JSON.stringify(v,(k,x)=>typeof x==='bigint'?x+'n':typeof x==='function'?'[function]':x,2);return s===undefined?String(v):s}catch{return String(v)}};
for(const k of ['log','info','warn','error','debug'])console[k]=(...a)=>{if(out.length<2000)out.push((k==='log'?'':k+': ')+a.map(show).join(' '))};console.table=v=>console.log(v);
const done=e=>postMessage({out,error:e?show(e):null});`;
    const url = URL.createObjectURL(new Blob([`${prelude}\n(async()=>{\n${source}\n})().then(v=>{if(v!==undefined)out.push('returned '+show(v));done()},done);`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const end = fn => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); fn(); };
    const timer = setTimeout(() => end(() => reject(new Error(`Stopped after ${limit / 1000} seconds. Is there a loop that never ends?`))), limit);
    worker.onmessage = e => end(() => resolve(e.data));
    worker.onerror = e => { e.preventDefault(); end(() => reject(new Error(e.message ? `${e.message} (line ${Math.max(1, e.lineno - prelude.split('\n').length - 1)})` : 'The code could not be started.'))); };
  });
}
const sheet = (html, css) => `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;margin:16px}${css.replace(/<\/style/gi, '<\\/style')}</style></head><body>${html}</body></html>`;

/* a picture of some code */
const KEYWORDS = new Set('async await break case catch class const continue default def do elif else enum export extends false fn for from func function if import in interface let match new nil none null of public private return self static struct switch this throw true try type var void while yield select where insert update delete create table'.split(' '));
export function colourise(src) {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?<=^|\s)#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)/g;
  const out = []; let at = 0, m;
  while ((m = re.exec(src))) {
    if (m.index > at) out.push([src.slice(at, m.index), 'plain']);
    out.push([m[0], m[1] ? 'comment' : m[2] ? 'string' : m[3] ? 'number' : KEYWORDS.has(m[4].toLowerCase()) ? 'keyword' : src[re.lastIndex] === '(' ? 'call' : 'plain']);
    at = re.lastIndex;
  }
  if (at < src.length) out.push([src.slice(at), 'plain']);
  return out;
}
const THEMES = {
  night: { back: ['#1f3b2d', '#121712'], panel: '#171d18', plain: '#e6ede2', comment: '#7f907f', string: '#a9d58e', number: '#e2bf70', keyword: '#efa08c', call: '#8cc6e0' },
  paper: { back: ['#cfdcc8', '#e8eee3'], panel: '#fdfefc', plain: '#1a1f1b', comment: '#6d7a70', string: '#45702c', number: '#7d5a0c', keyword: '#a03f2a', call: '#226480' },
  dusk: { back: ['#534c9e', '#96376a'], panel: '#1d1a2e', plain: '#ece9ff', comment: '#8d88b5', string: '#85d1c3', number: '#e7b07a', keyword: '#f2a1b4', call: '#a3bcf0' },
};
async function picture({ text, theme, numbers, title, size = 28, pad = 56, scale = 1 }) {
  if (!text.trim()) throw new Error('Paste some code first.');
  const t = THEMES[theme], rows = lines(text.replace(/\t/g, '  ').replace(/\n+$/, ''));
  if (rows.length > 300) throw new Error('Pictures work best up to 300 lines.');
  await document.fonts.load(`${size}px JetBrains`);
  const font = `${size}px JetBrains, monospace`, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  g.font = font;
  const charW = g.measureText('M').width, lineH = Math.round(size * 1.57), inner = 36, gutter = numbers ? charW * (String(rows.length).length + 2) : 0;
  const width = Math.min(4000, Math.ceil(Math.max(560, Math.max(...rows.map(r => g.measureText(r).width)) + gutter + inner * 2)) + pad * 2);
  const height = rows.length * lineH + inner * 2 + 56 + pad * 2;
  if (Math.max(width, height) * scale > 16000) throw new Error('That picture would be too large. Lower the export scale.');
  canvas.width = width * scale; canvas.height = height * scale;
  g.scale(scale, scale);
  const back = g.createLinearGradient(0, 0, width, height); back.addColorStop(0, t.back[0]); back.addColorStop(1, t.back[1]);
  g.fillStyle = back; g.fillRect(0, 0, width, height);
  g.shadowColor = '#0006'; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillStyle = t.panel;
  g.beginPath(); g.roundRect(pad, pad, width - pad * 2, height - pad * 2, 22); g.fill(); g.shadowColor = 'transparent';
  ['#e86a5c', '#e8b94c', '#6cbf6a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(pad + 32 + i * 30, pad + 34, 8, 0, 7); g.fill(); });
  g.font = '22px Figtree, sans-serif'; g.fillStyle = t.comment; g.textAlign = 'center'; g.fillText(title, width / 2, pad + 42);
  g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle';
  let x = pad + inner + gutter, row = 0; const y = () => pad + 56 + inner / 2 + lineH * (row + .5);
  const number = () => { if (!numbers) return; g.fillStyle = t.comment; g.textAlign = 'right'; g.fillText(String(row + 1), pad + inner + gutter - charW, y()); g.textAlign = 'left'; };
  number();
  for (const [piece, kind] of colourise(rows.join('\n'))) piece.split('\n').forEach((part, i) => {
    if (i) { row++; x = pad + inner + gutter; number(); }
    g.fillStyle = t[kind]; g.fillText(part, x, y()); x += g.measureText(part).width;
  });
  return { canvas, name: 'code.png' };
}

export default [
  code('yaml-formatter', 'align-left', 'YAML formatter', 'Check YAML and lay it out evenly.', 'name:    Sorted\ntags: [ a,b ]\nnested: {x: 1, y: [2,3]}', async (s, v) => {
    const { yaml, docs } = await readYaml(s);
    if (!docs.length) throw new Error('Add some YAML first.');
    return { text: docs.map(d => yaml.dump(d, { indent: Number(v.indent), lineWidth: 100, noRefs: true, sortKeys: v.sort })).join('---\n'), name: 'data.yaml', note: /(^|\s)#/.test(s) ? 'Comments are not kept when the file is laid out again.' : undefined };
  }, { label: 'YAML', accept: '.yaml,.yml', fields: [sel('indent', 'Indent', ['2', '4']), check('sort', 'Sort names A to Z')] }),
  code('yaml-json', 'arrow-left-right', 'YAML and JSON converter', 'Switch a document between YAML and JSON.', YAML, async (s, v) => {
    if (v.way === 'yaml') { const data = C.readJson(s); const yaml = await lib('yaml'); return { text: yaml.dump(data, { lineWidth: 100, noRefs: true }), name: 'data.yaml' }; }
    const { docs } = await readYaml(s);
    if (!docs.length) throw new Error('Add some YAML first.');
    return json(pretty(docs.length === 1 ? docs[0] : docs, '2'));
  }, { label: 'YAML or JSON', accept: '.yaml,.yml', fields: [sel('way', 'Direction', [['json', 'YAML to JSON'], ['yaml', 'JSON to YAML']])] }),
  code('xml-formatter', 'code-xml', 'XML formatter', 'Indent XML so its structure is easy to read.', '<?xml version="1.0"?><list><item id="1"><name>Tea</name><price>2.5</price></item><item id="2"/></list>', (s, v) => ({ text: writeXml(readXml(s), gap(v.indent)), name: 'data.xml', mime: 'application/xml' }), { label: 'XML', accept: '.xml,text/xml,application/xml', fields: [INDENT] }),
  code('xml-validator', 'circle-check', 'XML validator', 'Check that XML is well formed and find the first mistake.', '<list>\n  <item id="1">Tea</item>\n  <item id="2">Cake</itm>\n</list>', s => {
    try { const nodes = readXml(s); let count = 0; const walk = n => { if (n.name) { count++; n.children.forEach(walk); } }; nodes.forEach(walk); return { headline: ['Well formed', 'No mistakes found.'], rows: [['Elements', count]], after: 'This checks the shape of the XML, not whether it follows a schema.' }; }
    catch (e) { if (!e.line) throw e; return { headline: ['Not well formed', e.message], text: lines(s)[e.line - 1]?.slice(0, 400) }; }
  }, { label: 'XML', accept: '.xml,text/xml,application/xml' }),

  code('json-minifier', 'minimize-2', 'JSON minifier', 'Squeeze JSON onto one line.', '{\n  "name": "Sorted",\n  "list": [1, 2, 3]\n}', s => { const out = JSON.stringify(C.readJson(s)); return { rows: saved(s, out), ...json(out, 'data.min.json') }; }, { label: 'JSON', accept: '.json,application/json' }),
  code('json-sort-keys', 'arrow-down-a-z', 'JSON key sorter', 'Put the names in every object in A to Z order.', '{"zebra":1,"apple":{"y":2,"x":1}}', (s, v) => json(pretty(C.sortKeys(C.readJson(s)), v.indent)), { label: 'JSON', accept: '.json,application/json', fields: [INDENT] }),
  code('json-flatten', 'fold-vertical', 'JSON flattener', 'Turn nested JSON into one level of dotted paths.', '{"user":{"name":"Asha","tags":["a","b"]}}', s => json(pretty(C.flatten(C.readJson(s)), '2')), { label: 'JSON' }),
  code('json-unflatten', 'unfold-vertical', 'JSON unflattener', 'Rebuild nested JSON from dotted paths.', '{\n  "user.name": "Asha",\n  "user.tags[0]": "a",\n  "user.tags[1]": "b"\n}', s => json(pretty(C.unflatten(C.readJson(s)), '2')), { label: 'Flat JSON' }),
  code('json-escape', 'quote', 'JSON string escaper', 'Make any text safe to place inside a JSON string.', 'She said "hello"\nand left\ta tab.', (s, v) => { const out = JSON.stringify(s); return v.quotes ? out : out.slice(1, -1); }, { label: 'Text', fields: [check('quotes', 'Include the surrounding quotes', true)] }),
  code('json-unescape', 'text-quote', 'JSON string unescaper', 'Read an escaped JSON string back as plain text.', '"She said \\"hello\\"\\nand left."', s => {
    const t = s.trim(), body = t.startsWith('"') && t.endsWith('"') && t.length > 1 ? t : `"${t}"`;
    try { const out = JSON.parse(body); if (typeof out === 'string') return out; } catch {}
    throw new Error('This is not a correctly escaped JSON string.');
  }, { label: 'Escaped string' }),
  dev('json-path', 'route', 'JSONPath tester', 'Pick values out of JSON with a path.', {
    accept: '.json,application/json', fields: [area('text', 'JSON', '{\n  "books": [\n    { "title": "Rivers", "price": 9 },\n    { "title": "Hills", "price": 15 }\n  ]\n}'), line('path', 'Path', '$.books[?(@.price < 10)].title', { mono: true, wide: true })],
    help: 'Supports names, [0], [-1], [1:3], *, .. and simple ?(@.name < 5) filters.',
    run: v => { const found = query(C.readJson(v.text), v.path); return { rows: [['Matches', found.length], ...(found.length && found.length <= 20 ? [['At', found.map(f => f.path).join('\n')]] : [])], ...json(pretty(found.map(f => f.value), '2'), 'matches.json') }; },
  }),
  code('json-to-typescript', 'file-type-corner', 'JSON to TypeScript', 'Draft TypeScript interfaces from example JSON.', '{"id":7,"name":"Asha","tags":["a"],"posts":[{"title":"Hi","likes":3},{"title":"Yo","draft":true}]}', (s, v) => ({ text: toTypes(C.readJson(s), v.root || 'Root'), name: 'types.ts' }), { label: 'JSON', accept: '.json,application/json', fields: [line('root', 'Top type name', 'Root')] }),

  code('sql-formatter', 'database', 'SQL formatter', 'Lay out a query so it reads clearly.', "select u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.city = 'Pune' group by u.name order by orders desc limit 10;", async (s, v) => {
    if (!s.trim()) throw new Error('Paste a query first.');
    const f = await lib('sql');
    try { return { text: f.format(s, { language: v.dialect, tabWidth: Number(v.indent), keywordCase: v.caps }), name: 'query.sql' }; }
    catch (e) { throw new Error(`Could not read this SQL: ${String(e.message).split('\n')[0]}`); }
  }, { label: 'SQL', accept: '.sql', fields: [sel('dialect', 'Dialect', [['sql', 'Standard'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['transactsql', 'SQL Server'], ['bigquery', 'BigQuery']]), sel('caps', 'Keywords', [['upper', 'CAPITALS'], ['lower', 'small'], ['preserve', 'As written']]), sel('indent', 'Indent', ['2', '4'])] }),
  code('sql-minifier', 'database', 'SQL minifier', 'Remove comments and spare space from a query.', 'SELECT id, name -- the basics\nFROM users\n/* only active */\nWHERE active = 1;', s => { const out = minifySql(s); return { rows: saved(s, out), text: out, name: 'query.min.sql' }; }, { label: 'SQL', accept: '.sql' }),
  code('html-formatter', 'code-xml', 'HTML formatter', 'Indent HTML by its nesting.', '<!doctype html><html><head><title>Hi</title></head><body><main><h1>Hello</h1><p>Some <b>bold</b> text.</p><ul><li>one</li><li>two</li></ul></main></body></html>', (s, v) => ({ text: formatHtml(s, gap(v.indent)), name: 'page.html', mime: 'text/html' }), { label: 'HTML', accept: '.html,.htm', fields: [INDENT], help: 'Line breaks between inline elements can show up as spaces on a page.' }),
  code('html-minifier', 'minimize-2', 'HTML minifier', 'Shrink HTML by removing comments and spare space.', '<!-- note -->\n<ul>\n    <li>  one  </li>\n    <li>two <b>bold</b> words</li>\n</ul>\n<pre>  keep   this </pre>', (s, v) => { const out = minifyHtml(s, v); return { rows: saved(s, out), text: out, name: 'page.min.html', mime: 'text/html' }; }, { label: 'HTML', accept: '.html,.htm', fields: [check('comments', 'Remove comments', true)] }),
  code('css-formatter', 'paintbrush', 'CSS formatter', 'Lay out stylesheets one rule and one property per line.', '.card{color:#123;padding:4px 8px}@media (max-width:600px){.card,.panel:hover{display:none}}', (s, v) => ({ text: formatCss(s, gap(v.indent)), name: 'styles.css', mime: 'text/css' }), { label: 'CSS', accept: '.css,text/css', fields: [INDENT] }),
  code('css-minifier', 'minimize-2', 'CSS minifier', 'Shrink a stylesheet without changing what it does.', '/* card */\n.card {\n  color : #123 ;\n  width: calc(100% - 8px);\n  font-family: "Two  Spaces", serif;\n}\n.empty { }', s => { const out = minifyCss(s); return { rows: saved(s, out), text: out, name: 'styles.min.css', mime: 'text/css' }; }, { label: 'CSS', accept: '.css,text/css' }),

  dev('csv-to-sql', 'file-spreadsheet', 'CSV to SQL', 'Turn spreadsheet rows into INSERT statements.', {
    accept: '.csv,text/csv', fields: [area('text', 'CSV', 'id,name,city,active\n1,Asha,Pune,true\n2,O\'Brien,Cork,false'), sel('delimiter', 'Separator', C.DELIMITERS), ...sqlOptions],
    run: v => { const t = C.table(v.text, v.delimiter); return { rows: [['Rows', t.body.length]], text: inserts(v.table, t.head, t.body.map(r => r.map(C.typed)), v), name: 'insert.sql' }; },
  }),
  dev('json-to-sql', 'file-json', 'JSON to SQL', 'Turn a list of JSON objects into INSERT statements.', {
    accept: '.json,application/json', fields: [area('text', 'JSON', '[\n  { "id": 1, "name": "Asha", "score": 9.5 },\n  { "id": 2, "name": "Ben", "tags": ["x"] }\n]'), ...sqlOptions],
    run: v => {
      const data = C.readJson(v.text), list = Array.isArray(data) ? data : [data];
      if (!list.length || !list.every(o => o && typeof o === 'object' && !Array.isArray(o))) throw new Error('This needs a list of objects.');
      const head = [...new Set(list.flatMap(Object.keys))];
      return { rows: [['Rows', list.length]], text: inserts(v.table, head, list.map(o => head.map(h => Object.hasOwn(o, h) ? o[h] : null)), v), name: 'insert.sql' };
    },
  }),
  dev('sql-insert-generator', 'table-properties', 'SQL insert builder', 'Name the columns, paste the rows, get the statements.', {
    fields: [line('columns', 'Columns', 'id, name, city', { wide: true }), area('text', 'Rows, one per line, values split by commas', '1, Asha, Pune\n2, "King, Ben", Leeds', { rows: 7 }), ...sqlOptions],
    run: v => {
      const head = C.parse(v.columns)[0]?.map(c => c.trim()).filter(Boolean) ?? [];
      if (!head.length) throw new Error('Name the columns.');
      const body = lines(v.text).filter(l => l.trim()).map((l, i) => { const r = C.parse(l.replace(/,\s+"/g, ',"').trim())[0].map(c => c.trim()); if (r.length !== head.length) throw new Error(`Row ${i + 1} has ${r.length} values, but there are ${head.length} columns.`); return r.map(C.typed); });
      if (!body.length) throw new Error('Add at least one row.');
      return { text: inserts(v.table, head, body, v), name: 'insert.sql' };
    },
  }),
  code('sql-in-clause', 'brackets', 'SQL IN list builder', 'Turn a pasted list into the inside of IN ( ).', 'A-100\nA-102\nA-102\nB-7', (s, v) => {
    let items = s.split(/[\n,;\t]+/).map(x => x.trim()).filter(Boolean);
    if (v.unique) items = [...new Set(items)];
    if (!items.length) throw new Error('Paste some values.');
    const numeric = v.quote === 'auto' && items.every(C.isNumber);
    const values = items.map(x => v.quote === 'never' || numeric ? x : `'${x.replace(/'/g, "''")}'`);
    return { rows: [['Values', items.length]], text: `${v.column ? `${v.column} ` : ''}IN (${values.join(v.multi ? ',\n  ' : ', ')})` };
  }, { label: 'Values', fields: [line('column', 'Column (optional)', 'sku'), sel('quote', 'Quotes', [['auto', 'Only for text'], ['always', 'Always'], ['never', 'Never']]), check('unique', 'Remove repeats', true), check('multi', 'One per line')] }),

  dev('mock-data-generator', 'users', 'Test data generator', 'Rows of made-up people and values, saved as CSV, JSON or SQL.', {
    fields: [...mockFields, sel('as', 'Show as', [['table', 'Table'], ['csv', 'CSV'], ['json', 'JSON'], ['sql', 'SQL']])], button: 'Make new rows', help: mockHelp, stack: true,
    run: v => { const t = mock(v.spec, v.count); if (v.as === 'table') return { table: { head: t.head, rows: t.body, name: 'test-data.csv' } }; if (v.as === 'csv') return { text: C.write([t.head, ...t.body]), name: 'test-data.csv' }; if (v.as === 'sql') return { text: inserts('test_data', t.head, t.body, { batch: true }), name: 'test-data.sql' }; return json(pretty(t.body.map(r => Object.fromEntries(t.head.map((h, i) => [h, r[i]]))), '2'), 'test-data.json'); },
  }),
  dev('mock-json', 'braces', 'Test JSON generator', 'A list of made-up JSON objects in the shape you describe.', {
    fields: mockFields, button: 'Make new objects', help: mockHelp,
    run: v => { const t = mock(v.spec, v.count); return json(pretty(t.body.map(r => Object.fromEntries(t.head.map((h, i) => [h, r[i]]))), '2'), 'test.json'); },
  }),
  dev('mock-csv', 'sheet', 'Test CSV generator', 'A CSV file of made-up rows in the shape you describe.', {
    fields: [...mockFields, sel('delimiter', 'Separator', C.DELIMITERS.slice(1))], button: 'Make new rows', help: mockHelp,
    run: v => { const t = mock(v.spec, v.count); return { text: C.write([t.head, ...t.body], v.delimiter), name: 'test.csv' }; },
  }),

  dev('html-playground', 'monitor', 'HTML playground', 'Write HTML and CSS and watch the page update.', {
    fields: [area('html', 'HTML', '<h1>Hello</h1>\n<p class="note">Edit me.</p>', { rows: 8 }), area('css', 'CSS', '.note { color: #26583f; font-size: 20px; }', { rows: 6 })], resultTitle: 'Preview',
    help: 'The preview cannot run scripts or load anything from other sites. Use the JavaScript playground for code.',
    run: v => ({ html: sheet(v.html, v.css), files: [{ name: 'page.html', blob: new Blob([sheet(v.html, v.css)], { type: 'text/html' }) }] }),
  }),
  dev('css-playground', 'swatch-book', 'CSS playground', 'Try styles on a ready-made set of elements.', {
    fields: [area('css', 'CSS', 'button {\n  background: #26583f;\n  color: white;\n  border: 0;\n  padding: 10px 18px;\n  border-radius: 999px;\n}\n.card {\n  box-shadow: 0 8px 24px #0002;\n  padding: 16px;\n  border-radius: 14px;\n}', { rows: 14 }), area('html', 'Elements to style', '<div class="card">\n  <h2>Card title</h2>\n  <p>A paragraph with a <a href="#">link</a>.</p>\n  <button>Button</button>\n</div>', { rows: 6 })], resultTitle: 'Preview',
    run: v => ({ html: sheet(v.html, v.css) }),
  }),
  dev('javascript-playground', 'square-terminal', 'JavaScript playground', 'Run a snippet and read what it prints.', {
    fields: [area('text', 'JavaScript', 'const prices = [4.5, 12, 7];\nconsole.log(prices.map(p => p * 1.2));\nreturn prices.reduce((a, b) => a + b, 0);', { rows: 14 })], button: 'Run code', manual: true, browserOnly: true,
    help: 'Runs apart from the page, stops after 4 seconds and cannot reach other sites. await and return work.',
    run: async v => { const r = await runScript(v.text); return { note: r.error ? `Stopped by ${r.error}` : undefined, text: r.out.join('\n') || '(nothing was printed)', name: 'output.txt' }; },
  }),
  dev('code-to-image', 'image-down', 'Code to image', 'Make a shareable picture of a code snippet.', {
    fields: [area('text', 'Code', "function greet(name) {\n  // say hello\n  return `Hello, ${name}!`;\n}\n\ngreet('Asha');", { rows: 10 }), line('title', 'Window title', 'greet.js'), sel('theme', 'Colours', [['night', 'Night'], ['paper', 'Paper'], ['dusk', 'Dusk']]), range('size', 'Text size', 28, 16, 48), range('pad', 'Space around', 56, 0, 160, 8), range('scale', 'Export scale', 1, 1, 3), check('numbers', 'Line numbers', true)], browserOnly: true, resultTitle: 'Picture', stack: true,
    run: picture,
  }),
];
