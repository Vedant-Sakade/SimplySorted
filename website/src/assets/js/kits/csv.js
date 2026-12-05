// CSV and JSON reading and writing, shared by the data and developer kits.
export function guessDelimiter(text) {
  const sample = text.slice(0, 5000);
  let best = ',', score = -1;
  for (const d of [',', ';', '\t', '|']) {
    const rows = parse(sample, d).slice(0, 10);
    const width = rows[0]?.length || 1;
    const s = width > 1 ? rows.filter(r => r.length === width).length * 100 + width : 0;
    if (s > score) { score = s; best = d; }
  }
  return best;
}

export function parse(text, delimiter = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false, i = 0;
  const src = text.replace(/^﻿/, '');
  while (i < src.length) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i += 2; continue; } quoted = false; i++; continue; }
      cell += c; i++; continue;
    }
    if (c === '"' && cell === '') { quoted = true; i++; continue; }
    if (c === delimiter) { row.push(cell); cell = ''; i++; continue; }
    if (c === '\n' || c === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; i += c === '\r' && src[i + 1] === '\n' ? 2 : 1; continue; }
    cell += c; i++;
  }
  if (cell !== '' || row.length || quoted) { row.push(cell); rows.push(row); }
  return rows;
}

export function unclosedQuote(text, delimiter) {
  let quoted = false, line = 1, opened = 0, cellStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') i++; else quoted = false; } continue; }
    if (c === '"' && cellStart) { quoted = true; opened = line; cellStart = false; continue; }
    cellStart = c === delimiter || c === '\n' || c === '\r';
  }
  return quoted ? opened : 0;
}

export const quote = (v, delimiter = ',', always = false) => {
  const s = v == null ? '' : String(v);
  return always || s.includes(delimiter) || /["\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const write = (rows, delimiter = ',', always = false) => rows.map(r => r.map(v => quote(v, delimiter, always)).join(delimiter)).join('\n');

export const DELIMITERS = [['auto', 'Detect'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Bar']];

// Reads a table with a header row. Short rows are padded so every row has the same width.
export function table(text, delimiter = 'auto') {
  if (!text.trim()) throw new Error('Add some CSV first.');
  const d = delimiter === 'auto' ? guessDelimiter(text) : delimiter;
  const open = unclosedQuote(text, d);
  if (open) throw new Error(`A quote opened on line ${open} is never closed.`);
  const rows = parse(text, d).filter(r => !(r.length === 1 && r[0] === ''));
  const width = Math.max(...rows.map(r => r.length));
  const pad = r => [...r, ...Array(width - r.length).fill('')];
  const [head, ...body] = rows.map(pad);
  return { head, body, delimiter: d };
}

export const column = (head, wanted) => {
  const w = String(wanted).trim();
  if (!w) throw new Error('Name a column.');
  let i = head.findIndex(h => h.trim() === w);
  if (i < 0) i = head.findIndex(h => h.trim().toLowerCase() === w.toLowerCase());
  if (i < 0 && /^\d+$/.test(w) && +w >= 1 && +w <= head.length) i = +w - 1;
  if (i < 0) throw new Error(`There is no column called “${w}”. Columns: ${head.join(', ')}.`);
  return i;
};

export const isNumber = s => /^\s*-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(s);
export const typed = s => {
  const t = s.trim();
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^null$/i.test(t)) return null;
  // Keep codes such as 007 or very long numbers as text so nothing is lost.
  if (isNumber(t) && !/^-?0\d/.test(t) && t.replace(/\D/g, '').length <= 15) return Number(t);
  return s;
};

export const objects = (head, body, types = false) => {
  const names = []; const used = new Map();
  head.forEach((h, i) => { const base = h || `column_${i + 1}`; const n = used.get(base) || 0; used.set(base, n + 1); names.push(n ? `${base}_${n + 1}` : base); });
  return body.map(r => Object.fromEntries(names.map((h, i) => [h, types ? typed(r[i]) : r[i]])));
};

/* JSON */
// Finds where JSON goes wrong, because browsers word their own messages differently.
export function locate(text) {
  let i = 0;
  const fail = what => { const before = text.slice(0, i).split('\n'); const e = new Error(`Line ${before.length}, column ${before.at(-1).length + 1}: ${what}.`); e.line = before.length; throw e; };
  const space = () => { while (/[ \t\r\n]/.test(text[i] ?? '')) i++; };
  const string = () => {
    i++;
    while (i < text.length) {
      const c = text[i];
      if (c === '"') { i++; return; }
      if (c === '\\') { if (!/^(["\\/bfnrt]|u[0-9a-fA-F]{4})/.test(text.slice(i + 1, i + 6))) fail('a backslash is followed by something JSON does not allow'); i += 2; continue; }
      if (c < ' ') fail('a line break or tab inside a string has to be written as \\n or \\t');
      i++;
    }
    fail('a string is never closed');
  };
  const value = depth => {
    if (depth > 500) fail('nested too deeply');
    space();
    const c = text[i];
    if (c === undefined) fail('the text ends before the value is complete');
    if (c === '"') return string();
    if (c === '{' || c === '[') {
      const close = c === '{' ? '}' : ']';
      i++; space();
      if (text[i] === close) { i++; return; }
      for (;;) {
        space();
        if (c === '{') {
          if (text[i] !== '"') fail(text[i] === "'" ? 'names need double quotes, not single quotes' : text[i] === close ? 'there is a comma with nothing after it' : 'a name in double quotes was expected');
          string(); space();
          if (text[i] !== ':') fail('a colon was expected');
          i++;
        } else if (text[i] === close) fail('there is a comma with nothing after it');
        value(depth + 1); space();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === close) { i++; return; }
        fail(`a comma or ${close} was expected`);
      }
    }
    const m = text.slice(i, i + 400).match(/^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/);
    if (!m) fail(c === "'" ? 'strings need double quotes, not single quotes' : c === '/' ? 'JSON does not allow comments' : `“${c}” is not expected here`);
    i += m[0].length;
  };
  value(0); space();
  if (i < text.length) fail('there is extra text after the value');
}

export function readJson(text) {
  if (!text.trim()) throw new Error('Add some JSON first.');
  try { return JSON.parse(text); }
  catch (error) { locate(text); throw error; }
}

export const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.localeCompare(b)).map(k => [k, sortKeys(v[k])])) : v;

export function flatten(value, prefix = '', out = {}) {
  if (value && typeof value === 'object' && Object.keys(value).length) {
    for (const [k, v] of Object.entries(value)) {
      const key = Array.isArray(value) ? `${prefix}[${k}]` : /[.\[\]]/.test(k) || k === '' ? `${prefix}[${JSON.stringify(k)}]` : prefix ? `${prefix}.${k}` : k;
      flatten(v, key, out);
    }
  } else out[prefix || '$'] = value;
  return out;
}

export const pathSteps = path => {
  const steps = [];
  const re = /\.?([^.\[\]]+)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]/gy;
  let m, at = 0;
  while ((m = re.exec(path))) { steps.push(m[2] !== undefined ? Number(m[2]) : m[3] !== undefined ? JSON.parse(m[3]) : m[1]); at = re.lastIndex; }
  if (at !== path.length) throw new Error(`Cannot read the path “${path}”.`);
  return steps;
};

export function unflatten(flat) {
  if (!flat || typeof flat !== 'object' || Array.isArray(flat)) throw new Error('This needs one flat object of "path": value pairs.');
  if ('$' in flat && Object.keys(flat).length === 1) return flat.$;
  let root;
  for (const [path, value] of Object.entries(flat)) {
    const steps = pathSteps(path);
    root ??= typeof steps[0] === 'number' ? [] : {};
    let at = root;
    steps.forEach((step, i) => {
      if (step === '__proto__') throw new Error('The name __proto__ is not allowed.');
      if (i === steps.length - 1) { at[step] = value; return; }
      if (!Object.hasOwn(at, step)) at[step] = typeof steps[i + 1] === 'number' ? [] : {};
      else if (!at[step] || typeof at[step] !== 'object') throw new Error(`“${path}” clashes with another entry.`);
      at = at[step];
    });
  }
  return root ?? {};
}

// A table from any JSON: a list of objects becomes rows, nested values become dotted columns.
export function jsonRows(value) {
  const list = Array.isArray(value) ? value : [value];
  if (!list.length) throw new Error('The list is empty.');
  if (list.every(Array.isArray)) return { head: null, body: list.map(r => r.map(v => v && typeof v === 'object' ? JSON.stringify(v) : v)) };
  const flat = list.map(item => item && typeof item === 'object' ? flatten(item) : { value: item });
  const head = [...new Set(flat.flatMap(Object.keys))];
  return { head, body: flat.map(o => head.map(h => { const v = o[h]; return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : v; })) };
}
