import { tool, textTool, area, line, num, sel, check, fmt, plural, lines } from './f.js';
import * as C from './csv.js';
import { lib } from './lib.js';

const CSV = 'name,city,score,joined\nAsha,Pune,91,2026-01-14\nBen,Leeds,78,2025-11-02\nChloe,Lyon,85,2026-03-20\nBen,Leeds,78,2025-11-02\nDev,,64,2026-02-09';
const JSONS = '{\n  "name": "Sorted",\n  "tags": ["small", "local"],\n  "owner": { "id": 7, "active": true },\n  "items": [{ "sku": "A1", "price": 4.5 }, { "sku": "B2", "price": 12 }]\n}';
const LIST = '[\n  { "name": "Asha", "score": 91, "address": { "city": "Pune" } },\n  { "name": "Ben", "score": 78, "tags": ["new"] }\n]';
const CSVT = '.csv,.tsv,text/csv,text/tab-separated-values';
const JSONT = '.json,application/json';

const delim = (id = 'delimiter', label = 'Separator') => sel(id, label, C.DELIMITERS, 'auto');
const header = rows => ({ head: rows.head, rows: rows.body });
const out = (head, body, delimiter, name, rows = []) => ({ rows: [...rows, ['Rows', body.length]], text: C.write([head, ...body], delimiter), name, mime: 'text/csv' });
const csvTool = (id, icon, name, desc, run, fields = [], sample = CSV, accept = CSVT) => tool(id, 'data', icon, name, desc, {
  accept, fields: [area('text', 'CSV', sample), delim(), ...fields],
  run: v => run(C.table(v.text, v.delimiter), v),
});
const jsonTool = (id, icon, name, desc, run, fields = [], sample = JSONS) => tool(id, 'data', icon, name, desc, {
  accept: JSONT, fields: [area('text', 'JSON', sample), ...fields], fileName: 'data.json',
  run: v => run(C.readJson(v.text), v),
});
const INDENT = sel('indent', 'Indent', [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']]);
const pretty = (v, indent) => JSON.stringify(v, null, indent === 'tab' ? '\t' : Number(indent));
const asJson = (text, name = 'data.json') => ({ text, name, mime: 'application/json' });

export function describe(value) {
  let objects = 0, arrays = 0, values = 0, keys = 0, depth = 0;
  const walk = (v, d) => {
    depth = Math.max(depth, d);
    if (Array.isArray(v)) { arrays++; v.forEach(x => walk(x, d + 1)); }
    else if (v && typeof v === 'object') { objects++; for (const x of Object.values(v)) { keys++; walk(x, d + 1); } }
    else values++;
  };
  walk(value, 0);
  return [['Top level', Array.isArray(value) ? `list of ${value.length}` : value === null ? 'null' : typeof value === 'object' ? 'object' : typeof value], ['Objects', objects], ['Lists', arrays], ['Names', keys], ['Plain values', values], ['Deepest level', depth]];
}

export function schemaOf(value) {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) {
    if (!value.length) return { type: 'array' };
    return { type: 'array', items: value.map(schemaOf).reduce(merge) };
  }
  if (typeof value === 'object') return { type: 'object', properties: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, schemaOf(v)])), required: Object.keys(value) };
  if (typeof value === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number' };
  return { type: typeof value };
}
function merge(a, b) {
  if (a.anyOf || b.anyOf) return [...(b.anyOf || [b])].reduce((acc, s) => {
    const list = acc.anyOf || [acc];
    const i = list.findIndex(x => same(x, s));
    return i < 0 ? { anyOf: [...list, s] } : { anyOf: list.map((x, n) => n === i ? merge(x, s) : x) };
  }, a);
  if (!same(a, b)) return { anyOf: [a, b] };
  if (a.type === 'object') {
    const properties = { ...a.properties };
    for (const [k, v] of Object.entries(b.properties || {})) properties[k] = Object.hasOwn(properties, k) ? merge(properties[k], v) : v;
    return { type: 'object', properties, required: (a.required || []).filter(k => (b.required || []).includes(k)) };
  }
  if (a.type === 'array') return !a.items ? b : !b.items ? a : { type: 'array', items: merge(a.items, b.items) };
  return a.type === b.type ? a : { type: 'number' };
}
const same = (a, b) => a.type === b.type || (['integer', 'number'].includes(a.type) && ['integer', 'number'].includes(b.type));

export function jsonDiff(a, b, path = '$', found = []) {
  if (found.length > 2000) return found;
  const kind = v => Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v;
  if (kind(a) !== kind(b) || (a === null || typeof a !== 'object')) { if (a !== b) found.push(['Changed', path, JSON.stringify(a), JSON.stringify(b)]); return found; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const at = Array.isArray(a) ? `${path}[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`;
    if (!Object.hasOwn(a, k)) found.push(['Added', at, '', JSON.stringify(b[k])]);
    else if (!Object.hasOwn(b, k)) found.push(['Removed', at, JSON.stringify(a[k]), '']);
    else jsonDiff(a[k], b[k], at, found);
  }
  return found;
}

/* statistics */
export const numbers = text => {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const list = parts.map(Number);
  const bad = parts.filter((p, i) => !Number.isFinite(list[i]));
  if (bad.length) throw new Error(`These are not numbers: ${bad.slice(0, 5).join(', ')}. Separate numbers with spaces, commas or new lines.`);
  if (!list.length) throw new Error('Enter some numbers.');
  return list;
};
export const percentile = (sorted, p) => { const at = (sorted.length - 1) * p / 100, lo = Math.floor(at); return sorted[lo] + ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]) * (at - lo); };
export function stats(list) {
  const s = [...list].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0), mean = sum / n;
  const squares = s.reduce((a, b) => a + (b - mean) ** 2, 0);
  const counts = new Map(); for (const v of s) counts.set(v, (counts.get(v) || 0) + 1);
  const top = Math.max(...counts.values());
  return {
    n, sum, mean, median: percentile(s, 50), min: s[0], max: s[n - 1], range: s[n - 1] - s[0],
    mode: top > 1 ? [...counts].filter(c => c[1] === top).map(c => c[0]) : [],
    q1: percentile(s, 25), q3: percentile(s, 75),
    variance: squares / n, deviation: Math.sqrt(squares / n),
    sampleVariance: n > 1 ? squares / (n - 1) : NaN, sampleDeviation: n > 1 ? Math.sqrt(squares / (n - 1)) : NaN,
    sorted: s,
  };
}
const NUMBERS = '12, 15, 11, 19, 15, 22, 18, 15, 30';
const numbersTool = (id, icon, name, desc, run, fields = []) => tool(id, 'data', icon, name, desc, { fields: [area('text', 'Numbers', NUMBERS, { rows: 6, placeholder: 'Numbers separated by spaces, commas or lines' }), ...fields], run: v => run(numbers(v.text), v) });

/* charts */
const PALETTE = ['#2f6b4f', '#31688e', '#a3482f', '#8a6414', '#6a55a0', '#96376a', '#17695e', '#47585f'];
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function chart(labels, values, kind, title) {
  const W = 800, H = 460, parts = [`<rect width="${W}" height="${H}" fill="#fdfefc"/>`, `<text x="24" y="34" font-size="19" font-weight="700">${xml(title)}</text>`];
  const short = s => s.length > 14 ? `${s.slice(0, 13)}…` : s;
  if (kind === 'pie') {
    if (values.some(v => v < 0)) throw new Error('A pie chart cannot show negative numbers.');
    const total = values.reduce((a, b) => a + b, 0);
    if (!total) throw new Error('All the values are zero.');
    let angle = -Math.PI / 2;
    values.forEach((v, i) => {
      const next = angle + v / total * Math.PI * 2, x = a => 230 + 170 * Math.cos(a), y = a => 250 + 170 * Math.sin(a);
      const fill = PALETTE[i % PALETTE.length];
      parts.push(v === total ? `<circle cx="230" cy="250" r="170" fill="${fill}"/>` : v ? `<path d="M230 250 L${x(angle)} ${y(angle)} A170 170 0 ${next - angle > Math.PI ? 1 : 0} 1 ${x(next)} ${y(next)} Z" fill="${fill}" stroke="#fdfefc" stroke-width="2"/>` : '');
      if (i < 16) parts.push(`<rect x="450" y="${76 + i * 23}" width="14" height="14" rx="3" fill="${fill}"/><text x="472" y="${88 + i * 23}" font-size="14">${xml(short(labels[i]))} (${(v / total * 100).toFixed(1)}%)</text>`);
      angle = next;
    });
  } else {
    const hi = Math.max(0, ...values), lo = Math.min(0, ...values), span = hi - lo || 1;
    const left = 70, right = W - 20, top = 60, bottom = H - 60, y = v => bottom - (v - lo) / span * (bottom - top);
    for (let i = 0; i <= 4; i++) { const v = lo + span * i / 4; parts.push(`<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#1a1f1b1f"/><text x="${left - 8}" y="${y(v) + 4}" font-size="12" text-anchor="end">${xml(fmt(v, 2))}</text>`); }
    const step = (right - left) / values.length, every = Math.ceil(values.length / 12);
    if (kind === 'line') parts.push(`<polyline fill="none" stroke="${PALETTE[0]}" stroke-width="3" points="${values.map((v, i) => `${left + step * (i + .5)},${y(v)}`).join(' ')}"/>`, ...values.map((v, i) => `<circle cx="${left + step * (i + .5)}" cy="${y(v)}" r="4" fill="${PALETTE[0]}"/>`));
    else parts.push(...values.map((v, i) => `<rect x="${left + step * i + step * .15}" y="${Math.min(y(v), y(0))}" width="${step * .7}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="3" fill="${PALETTE[0]}"/>`));
    labels.forEach((l, i) => { if (i % every === 0) parts.push(`<text x="${left + step * (i + .5)}" y="${bottom + 20}" font-size="12" text-anchor="middle">${xml(short(l))}</text>`); });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, sans-serif" fill="#1a1f1b">${parts.join('')}</svg>`;
}

/* whole-table helpers */
const filterRows = (t, q) => q.trim() ? t.body.filter(r => r.some(c => c.toLowerCase().includes(q.trim().toLowerCase()))) : t.body;
const sortRows = (t, body, by, down) => {
  if (!by.trim()) return body;
  const i = C.column(t.head, by), compare = new Intl.Collator(undefined, { numeric: true }).compare;
  const sorted = [...body].sort((a, b) => C.isNumber(a[i]) && C.isNumber(b[i]) ? a[i] - b[i] : compare(a[i], b[i]));
  return down ? sorted.reverse() : sorted;
};
const dedupe = (body, key) => { const seen = new Map(); body.forEach(r => { const k = key(r); seen.set(k, [...(seen.get(k) || []), r]); }); return seen; };

export function columnProfile(t) {
  return t.head.map((h, i) => {
    const cells = t.body.map(r => r[i]), filled = cells.filter(c => c.trim() !== ''), nums = filled.filter(C.isNumber).map(Number);
    const kind = !filled.length ? 'empty' : nums.length === filled.length ? 'number' : filled.every(c => /^\d{4}-\d{2}-\d{2}/.test(c)) ? 'date' : filled.every(c => /^(true|false|yes|no)$/i.test(c)) ? 'yes/no' : 'text';
    const s = kind === 'number' ? stats(nums) : null;
    return [h || `(column ${i + 1})`, kind, filled.length, cells.length - filled.length, new Set(filled).size, s ? fmt(s.min) : '', s ? fmt(s.max) : '', s ? fmt(s.mean) : ''];
  });
}
const PROFILE = ['Column', 'Looks like', 'Filled', 'Blank', 'Different', 'Smallest', 'Largest', 'Average'];

const convert = (id, icon, name, desc, from, to, sample) => textTool(id, 'data', icon, name, desc, sample, (s, v) => {
  const t = C.table(s, from === 'pick' ? v.from : from);
  const target = to === 'pick' ? v.to : to;
  return { rows: [['Rows', t.body.length + 1], ['Columns', t.head.length]], text: C.write([t.head, ...t.body], target, v.quoteAll), name: target === '\t' ? 'data.tsv' : 'data.csv' };
}, { label: from === '\t' ? 'TSV' : 'CSV', accept: CSVT, fields: [...(from === 'pick' ? [delim('from', 'From')] : []), ...(to === 'pick' ? [sel('to', 'To', C.DELIMITERS.slice(1), ';')] : []), check('quoteAll', 'Quote every value')] });

export default [
  tool('csv-studio', 'data', 'table-2', 'CSV workbench', 'Open a CSV, search and sort it, then save it as CSV or JSON.', {
    accept: CSVT, stack: true, fields: [area('text', 'CSV', CSV, { rows: 7 }), delim(), line('search', 'Rows containing'), line('by', 'Sort by column'), check('down', 'Largest first'), line('keep', 'Keep only these columns', '', { placeholder: 'name, score' }), sel('as', 'Save as', [['table', 'Table'], ['csv', 'CSV'], ['json', 'JSON']])],
    run: v => {
      const t = C.table(v.text, v.delimiter);
      let body = sortRows(t, filterRows(t, v.search), v.by, v.down), head = t.head;
      if (v.keep.trim()) { const idx = v.keep.split(',').filter(x => x.trim()).map(x => C.column(t.head, x)); head = idx.map(i => t.head[i]); body = body.map(r => idx.map(i => r[i])); }
      const rows = [['Rows shown', `${body.length} of ${t.body.length}`], ['Columns', head.length]];
      if (v.as === 'csv') return { rows, text: C.write([head, ...body], t.delimiter), name: 'data.csv' };
      if (v.as === 'json') return { rows, ...asJson(JSON.stringify(C.objects(head, body, true), null, 2)) };
      return { rows, table: { head, rows: body, name: 'data.csv' } };
    },
  }),
  tool('json-studio', 'data', 'braces', 'JSON workbench', 'Check, format, sort, flatten and browse JSON in one place.', {
    accept: JSONT, fields: [area('text', 'JSON', JSONS), sel('do', 'Show', [['pretty', 'Formatted'], ['small', 'Minified'], ['tree', 'Tree'], ['table', 'Table'], ['flat', 'Flattened'], ['schema', 'Schema'], ['stats', 'Summary']]), INDENT, check('sort', 'Sort names A to Z')], fileName: 'data.json',
    run: v => {
      let data = C.readJson(v.text);
      if (v.sort) data = C.sortKeys(data);
      if (v.do === 'small') return asJson(JSON.stringify(data));
      if (v.do === 'tree') return { tree: data };
      if (v.do === 'table') { const t = C.jsonRows(data); return { table: { head: t.head, rows: t.body, name: 'data.csv' } }; }
      if (v.do === 'flat') return asJson(pretty(C.flatten(data), v.indent));
      if (v.do === 'schema') return asJson(pretty({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...schemaOf(data) }, v.indent), 'schema.json');
      if (v.do === 'stats') return { rows: describe(data) };
      return asJson(pretty(data, v.indent));
    },
  }),
  csvTool('csv-analyzer', 'chart-column', 'CSV analyzer', 'A profile of every column: kind, blanks, range and average.', t => ({ rows: [['Rows', t.body.length], ['Columns', t.head.length], ['Repeated rows', t.body.length - new Set(t.body.map(r => JSON.stringify(r))).size]], table: { head: PROFILE, rows: columnProfile(t), name: 'profile.csv' } })),
  csvTool('csv-cleaner', 'brush-cleaning', 'CSV cleaner', 'Trim cells, drop empty rows and columns, and remove repeats.', (t, v) => {
    let { head, body } = t;
    if (v.trim) { head = head.map(c => c.trim()); body = body.map(r => r.map(c => c.trim().replace(/[​﻿]/g, ''))); }
    const before = body.length, width = head.length;
    if (v.rows) body = body.filter(r => r.some(c => c !== ''));
    if (v.dupes) body = [...new Map(body.map(r => [JSON.stringify(r), r])).values()];
    if (v.columns) { const keep = head.map((h, i) => body.some(r => r[i] !== '')); head = head.filter((_, i) => keep[i]); body = body.map(r => r.filter((_, i) => keep[i])); }
    return out(head, body, t.delimiter, 'clean.csv', [['Rows removed', before - body.length], ['Columns removed', width - head.length]]);
  }, [check('trim', 'Trim cells', true), check('rows', 'Drop empty rows', true), check('dupes', 'Drop repeated rows', true), check('columns', 'Drop empty columns', true)], 'name , city ,note\n Asha ,Pune,\n\n,,\nBen,Leeds,\nBen,Leeds,'),
  csvTool('csv-chart', 'chart-pie', 'CSV chart maker', 'Draw a bar, line or pie chart from two columns.', (t, v) => {
    const label = v.label.trim() ? C.column(t.head, v.label) : 0;
    const value = v.value.trim() ? C.column(t.head, v.value) : t.head.findIndex((_, i) => i !== label && t.body.some(r => C.isNumber(r[i])) && t.body.every(r => !r[i] || C.isNumber(r[i])));
    if (value < 0) throw new Error('No column holds only numbers. Choose the value column.');
    const rows = t.body.filter(r => C.isNumber(r[value])).slice(0, 100);
    if (!rows.length) throw new Error(`The column “${t.head[value]}” holds no numbers.`);
    return { svg: chart(rows.map(r => r[label]), rows.map(r => Number(r[value])), v.kind, v.title || `${t.head[value]} by ${t.head[label]}`), svgName: 'chart.svg' };
  }, [sel('kind', 'Chart', [['bar', 'Bars'], ['line', 'Line'], ['pie', 'Pie']]), line('label', 'Label column', '', { placeholder: 'first column' }), line('value', 'Value column', '', { placeholder: 'first number column' }), line('title', 'Title')], 'month,sales\nJan,120\nFeb,180\nMar,150\nApr,240\nMay,210'),
  csvTool('csv-duplicates', 'copy-check', 'CSV duplicate finder', 'Find repeated rows, by all columns or one, and remove them.', (t, v) => {
    const i = v.by.trim() ? C.column(t.head, v.by) : -1;
    const groups = dedupe(t.body, r => { const k = i < 0 ? JSON.stringify(r) : r[i]; return v.nocase ? k.toLowerCase() : k; });
    const repeated = [...groups.values()].filter(g => g.length > 1);
    const kept = [...groups.values()].map(g => g[0]);
    if (v.show === 'repeats') return repeated.length ? { rows: [['Values that repeat', repeated.length]], table: { head: ['Times', ...t.head], rows: repeated.map(g => [g.length, ...g[0]]), name: 'repeats.csv' } } : { note: 'No repeats found.' };
    return out(t.head, kept, t.delimiter, 'unique.csv', [['Rows removed', t.body.length - kept.length]]);
  }, [line('by', 'Compare one column (optional)'), check('nocase', 'Ignore capitals'), sel('show', 'Show', [['clean', 'The file without repeats'], ['repeats', 'Only what repeats']])]),
  csvTool('csv-missing', 'circle-help', 'CSV missing values', 'Locate blank cells and fill or drop them.', (t, v) => {
    const blank = c => c.trim() === '' || (v.words && /^(na|n\/a|null|nan|-)$/i.test(c.trim()));
    const counts = t.head.map((h, i) => [h, t.body.filter(r => blank(r[i])).length]);
    const total = counts.reduce((a, c) => a + c[1], 0);
    const rows = [['Blank cells', total], ...counts.filter(c => c[1]).map(c => [`in ${c[0]}`, c[1]])];
    if (v.action === 'report') return { rows, table: { head: ['Row', ...t.head], rows: t.body.map((r, n) => [n + 2, ...r]).filter(r => r.slice(1).some(blank)) } };
    const body = v.action === 'drop' ? t.body.filter(r => !r.some(blank)) : t.body.map(r => r.map(c => blank(c) ? v.fill : c));
    return out(t.head, body, t.delimiter, 'filled.csv', rows);
  }, [sel('action', 'Do', [['report', 'Show rows with gaps'], ['fill', 'Fill the gaps'], ['drop', 'Drop those rows']]), line('fill', 'Fill with', 'unknown'), check('words', 'Count NA, N/A, null and - as blank', true)]),
  csvTool('csv-split-column', 'between-vertical-start', 'Split CSV column', 'Break one column into several at a separator.', (t, v) => {
    const i = C.column(t.head, v.column);
    if (!v.at) throw new Error('Say what to split at.');
    const pieces = t.body.map(r => r[i].split(v.at).map(p => v.trim ? p.trim() : p));
    const n = Math.max(1, ...pieces.map(p => p.length));
    if (n > 50) throw new Error('That would make more than 50 columns.');
    const names = Array.from({ length: n }, (_, k) => `${t.head[i]}_${k + 1}`);
    const splice = (r, add) => [...r.slice(0, i), ...(v.keep ? [r[i]] : []), ...add, ...r.slice(i + 1)];
    return out(splice(t.head, names), t.body.map((r, k) => splice(r, [...pieces[k], ...Array(n - pieces[k].length).fill('')])), t.delimiter, 'split.csv');
  }, [line('column', 'Column', 'name'), line('at', 'Split at', ' '), check('trim', 'Trim the pieces', true), check('keep', 'Keep the original')], 'name,city\nAsha Rao,Pune\nBen King,Leeds'),
  csvTool('csv-merge-columns', 'merge', 'Merge CSV columns', 'Join columns into one with the text you choose between.', (t, v) => {
    const idx = v.columns.split(',').filter(x => x.trim()).map(x => C.column(t.head, x));
    if (idx.length < 2) throw new Error('Name at least two columns, separated by commas.');
    const first = Math.min(...idx);
    const place = (r, value) => r.flatMap((c, i) => i === first ? [value, ...(v.keep ? [c] : [])] : idx.includes(i) && !v.keep ? [] : [c]);
    return out(place(t.head, v.name || idx.map(i => t.head[i]).join('_')), t.body.map(r => place(r, idx.map(i => r[i]).filter(x => !v.skip || x !== '').join(v.with))), t.delimiter, 'merged.csv');
  }, [line('columns', 'Columns', 'first, last'), line('with', 'Put between', ' '), line('name', 'New column name', 'full_name'), check('skip', 'Skip blank values', true), check('keep', 'Keep the originals')], 'first,last,city\nAsha,Rao,Pune\nBen,King,Leeds'),
  csvTool('csv-sort-filter', 'list-filter', 'Sort and filter CSV', 'Keep the rows that match and put them in order.', (t, v) => {
    let body = t.body;
    if (v.column.trim()) {
      const i = C.column(t.head, v.column), want = v.value.toLowerCase();
      const tests = { has: c => c.toLowerCase().includes(want), is: c => c.toLowerCase() === want, not: c => c.toLowerCase() !== want, more: c => C.isNumber(c) && Number(c) > Number(v.value), less: c => C.isNumber(c) && Number(c) < Number(v.value), blank: c => !c.trim(), filled: c => !!c.trim() };
      if (['more', 'less'].includes(v.op) && !C.isNumber(v.value)) throw new Error('Enter a number to compare with.');
      body = body.filter(r => tests[v.op](r[i]));
    }
    body = sortRows(t, body, v.by, v.down);
    return out(t.head, body, t.delimiter, 'filtered.csv', [['Rows before', t.body.length]]);
  }, [line('column', 'Filter column', 'score'), sel('op', 'Keep rows where it', [['has', 'contains'], ['is', 'equals'], ['not', 'does not equal'], ['more', 'is more than'], ['less', 'is less than'], ['blank', 'is blank'], ['filled', 'is not blank']], 'more'), line('value', 'Value', '70'), line('by', 'Sort by column', 'score'), check('down', 'Largest first', true)]),

  csvTool('csv-to-json', 'file-json', 'CSV to JSON', 'Turn spreadsheet rows into a list of JSON objects.', (t, v) => ({ rows: [['Objects', t.body.length]], ...asJson(pretty(v.shape === 'arrays' ? [t.head, ...t.body] : C.objects(t.head, t.body, v.types), v.indent)) }), [sel('shape', 'Shape', [['objects', 'Objects'], ['arrays', 'Lists']]), check('types', 'Read numbers and true/false', true), INDENT]),
  jsonTool('json-to-csv', 'file-spreadsheet', 'JSON to CSV', 'Turn a list of JSON objects into a spreadsheet file.', (data, v) => { const t = C.jsonRows(data); return { rows: [['Rows', t.body.length]], text: C.write(t.head ? [t.head, ...t.body] : t.body, v.delimiter), name: 'data.csv', mime: 'text/csv' }; }, [sel('delimiter', 'Separator', C.DELIMITERS.slice(1))], LIST),
  jsonTool('json-formatter', 'braces', 'JSON formatter', 'Lay out JSON neatly with the indent you like.', (data, v) => asJson(pretty(v.sort ? C.sortKeys(data) : data, v.indent)), [INDENT, check('sort', 'Sort names A to Z')], '{"name":"Sorted","tags":["small","local"],"owner":{"id":7,"active":true}}'),
  textTool('json-validator', 'data', 'circle-check', 'JSON validator', 'Check JSON and see the line where it goes wrong.', JSONS, s => {
    try { const data = C.readJson(s); return { headline: ['Valid', 'This is good JSON.'], rows: describe(data) }; }
    catch (e) { if (!s.trim()) throw e; const bad = e.line ? lines(s)[e.line - 1] : ''; return { headline: ['Not valid', e.message], text: bad ? bad.slice(0, 400) : undefined }; }
  }, { label: 'JSON', accept: JSONT }),
  jsonTool('json-viewer', 'list-tree', 'JSON viewer', 'Open and close the branches of a JSON document.', data => ({ rows: describe(data).slice(0, 2), tree: data })),
  jsonTool('json-schema', 'ruler', 'JSON schema generator', 'Draft a JSON Schema from an example document.', (data, v) => asJson(pretty({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...schemaOf(data) }, v.indent), 'schema.json'), [INDENT]),
  tool('json-diff', 'data', 'git-compare', 'JSON compare', 'List what was added, removed or changed between two documents.', {
    fields: [area('a', 'First', '{ "name": "Sorted", "version": 1, "tags": ["a"] }', { rows: 8 }), area('b', 'Second', '{ "name": "Sorted", "version": 2, "tags": ["a", "b"], "new": true }', { rows: 8 })],
    run: v => { const side = (t, which) => { try { return C.readJson(t); } catch (e) { throw new Error(`${which}: ${e.message}`); } }; const rows = jsonDiff(side(v.a, 'First'), side(v.b, 'Second')); return rows.length ? { rows: [['Differences', rows.length]], table: { head: ['What', 'Where', 'Before', 'After'], rows, name: 'differences.csv' } } : { note: 'Both documents hold the same data.' }; },
  }),

  convert('tsv-to-csv', 'arrow-right-left', 'TSV to CSV', 'Turn tab-separated text into comma-separated.', '\t', ',', 'name\tcity\tnote\nAsha\tPune\thello, there'),
  convert('csv-to-tsv', 'arrow-right-left', 'CSV to TSV', 'Turn comma-separated text into tab-separated.', ',', '\t', 'name,city,note\nAsha,Pune,"hello, there"'),
  convert('csv-delimiter-converter', 'separator-vertical', 'CSV separator changer', 'Switch between commas, semicolons, tabs and bars.', 'pick', 'pick', 'name,price\nTea,"2,50"\nCake,4'),
  textTool('csv-validator', 'data', 'shield-check', 'CSV validator', 'Check that every row has the right number of values.', 'name,city,score\nAsha,Pune,91\nBen,Leeds\n"Chloe,Lyon,85', (s, v) => {
    if (!s.trim()) throw new Error('Add some CSV first.');
    const d = v.delimiter === 'auto' ? C.guessDelimiter(s) : v.delimiter;
    const rows = C.parse(s, d), width = rows[0].length, problems = [];
    const open = C.unclosedQuote(s, d);
    if (open) problems.push([open, 'A quote opened here is never closed']);
    rows.forEach((r, i) => { if (r.length === 1 && r[0] === '') problems.push([i + 1, 'Empty row']); else if (r.length !== width) problems.push([i + 1, `${r.length} values, but the first row has ${width}`]); });
    const seen = new Set(); rows[0].forEach((h, i) => { if (!h.trim()) problems.push([1, `Column ${i + 1} has no name`]); else if (seen.has(h)) problems.push([1, `The name “${h}” is used twice`]); seen.add(h); });
    return { headline: problems.length ? [problems.length, problems.length === 1 ? 'problem found' : 'problems found'] : ['Valid', 'Every row matches the header.'], rows: [['Rows', rows.length], ['Columns', width], ['Separator', C.DELIMITERS.find(x => x[0] === d)?.[1] ?? d]], table: problems.length ? { head: ['Record', 'Problem'], rows: problems } : undefined };
  }, { label: 'CSV', accept: CSVT, fields: [delim()] }),
  csvTool('csv-formatter', 'align-justify', 'CSV formatter', 'Even out quoting and spacing, or line columns up to read.', (t, v) => {
    const rows = [t.head, ...t.body].map(r => v.trim ? r.map(c => c.trim()) : r);
    if (v.style === 'aligned') { const cells = rows.map(r => r.map(c => c.replace(/\r?\n/g, '⏎'))); const w = t.head.map((_, i) => Math.min(60, Math.max(...cells.map(r => [...r[i]].length)))); return { text: cells.map(r => r.map((c, i) => c + ' '.repeat(Math.max(0, w[i] - [...c].length))).join('  ').trimEnd()).join('\n'), name: 'table.txt' }; }
    return { text: C.write(rows, t.delimiter, v.style === 'quoted'), name: 'data.csv' };
  }, [sel('style', 'Style', [['tidy', 'Quote only where needed'], ['quoted', 'Quote everything'], ['aligned', 'Lined up for reading']]), check('trim', 'Trim cells', true)], ' name ,  city,"note"\n"Asha","Pune","hi"\nBen,Leeds,"a, b"'),

  numbersTool('statistics-calculator', 'sigma', 'Statistics calculator', 'Mean, median, mode, spread and quartiles of your numbers.', list => { const s = stats(list); return { headline: [fmt(s.mean), 'mean'], rows: [['Count', s.n], ['Sum', fmt(s.sum)], ['Median', fmt(s.median)], ['Mode', s.mode.length ? s.mode.map(m => fmt(m)).join(', ') : 'none'], ['Smallest', fmt(s.min)], ['Largest', fmt(s.max)], ['Range', fmt(s.range)], ['First quartile', fmt(s.q1)], ['Third quartile', fmt(s.q3)], ['Standard deviation (all)', fmt(s.deviation)], ['Standard deviation (sample)', fmt(s.sampleDeviation)]] }; }),
  numbersTool('standard-deviation', 'chart-spline', 'Standard deviation calculator', 'How spread out your numbers are, with the working.', (list, v) => {
    if (v.kind === 'sample' && list.length < 2) throw new Error('A sample needs at least two numbers.');
    const s = stats(list), dev = v.kind === 'sample' ? s.sampleDeviation : s.deviation, vari = v.kind === 'sample' ? s.sampleVariance : s.variance;
    return { headline: [fmt(dev, 6), 'standard deviation'], rows: [['Variance', fmt(vari, 6)], ['Mean', fmt(s.mean, 6)], ['Count', s.n], ['Standard error', fmt(dev / Math.sqrt(s.n), 6)], ['Coefficient of variation', s.mean ? `${fmt(dev / Math.abs(s.mean) * 100, 2)}%` : 'not defined when the mean is 0']], table: list.length <= 100 ? { head: ['Value', 'Difference from mean', 'Squared'], rows: list.map(x => [fmt(x), fmt(x - s.mean), fmt((x - s.mean) ** 2)]) } : undefined };
  }, [sel('kind', 'Your numbers are', [['sample', 'A sample'], ['all', 'The whole group']])]),
  numbersTool('percentile-calculator', 'percent', 'Percentile calculator', 'Find the value at a percentile, or where a value ranks.', (list, v) => {
    if (!(v.p >= 0 && v.p <= 100)) throw new Error('A percentile is a number from 0 to 100.');
    const s = stats(list);
    return { headline: [fmt(percentile(s.sorted, v.p), 6), `${fmt(v.p)}th percentile`], rows: [...(Number.isFinite(v.value) ? [[`Share of numbers at or below ${fmt(v.value)}`, `${fmt(list.filter(x => x <= v.value).length / list.length * 100, 2)}%`]] : []), ...[10, 25, 50, 75, 90, 95, 99].map(p => [`${p}th`, fmt(percentile(s.sorted, p), 4)])] };
  }, [num('p', 'Percentile', 90), num('value', 'Rank this value (optional)', 18)]),
];
