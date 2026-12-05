// Field and tool helpers shared by the kits. Kit files are read by the build (Node) as well as
// the browser, so nothing here may touch the page when it loads.
const make = type => (id, label, value, more = {}) => ({ type, id, label, value, ...more });

export const area = (id, label, value = '', more) => make('area')(id, label, value, more);
export const line = (id, label, value = '', more) => make('line')(id, label, value, more);
export const num = (id, label, value = '', more) => make('num')(id, label, value, more);
export const check = (id, label, value = false, more) => make('check')(id, label, value, more);
export const password = (id, label, value = '', more) => make('password')(id, label, value, more);
export const color = (id, label, value = '#26583f', more) => make('color')(id, label, value, more);
export const date = (id, label, value = '', more) => make('date')(id, label, value, more);
export const time = (id, label, value = '', more) => make('time')(id, label, value, more);
export const stamp = (id, label, value = '', more) => make('datetime-local')(id, label, value, more);
export const file = (id, label, accept = '', more) => make('file')(id, label, null, { accept, ...more });
export const range = (id, label, value, min, max, step = 1, more) => make('range')(id, label, value, { min, max, step, ...more });
export const sel = (id, label, choices, value, more) => {
  const list = choices.map(c => Array.isArray(c) ? c : [c, c]);
  return make('sel')(id, label, value ?? list[0][0], { choices: list, ...more });
};

// tool(id, category, icon, name, description, { fields, run, ... })
export const tool = (id, cat, icon, name, desc, more) => ({ id, cat, icon, name, desc, ...more });

// A tool that turns one piece of writing into another.
export const textTool = (id, cat, icon, name, desc, sample, run, more = {}) => {
  const { fields = [], label = 'Input', rows, ...rest } = more;
  return tool(id, cat, icon, name, desc, {
    fields: [area('text', label, sample, { prose: rest.prose, rows }), ...fields],
    run: (v, ctx) => run(v.text, v, ctx),
    ...rest,
  });
};

/* number helpers */
export const need = (value, name) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Enter a number for ${name}.`);
  return value;
};
export const positive = (value, name) => {
  if (!(need(value, name) > 0)) throw new Error(`${name[0].toUpperCase()}${name.slice(1)} has to be more than zero.`);
  return value;
};
export const whole = (value, name, min = -Number.MAX_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isInteger(need(value, name)) || value < min || value > max) throw new Error(`${name[0].toUpperCase()}${name.slice(1)} has to be a whole number from ${min} to ${max}.`);
  return value;
};
export const fmt = (n, places = 4) => Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: places }) : '—';
export const money = n => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
export const plural = (n, word, many = `${word}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? word : many}`;
export const lines = text => text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n');

/* randomness that is safe enough for passwords: no modulo bias */
export const randomBelow = max => {
  if (!(max > 0) || max > 2 ** 32) throw new Error('That range is too large.');
  const limit = 2 ** 32 - (2 ** 32 % max), box = new Uint32Array(1);
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % max;
};
export const pick = list => list[randomBelow(list.length)];
export const shuffle = list => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = randomBelow(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));
export const toHex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
export const toBase64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
export const fromBase64 = text => {
  const clean = text.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.replace(/=+$/, '').length % 4 === 1) throw new Error('That is not valid Base64.');
  return Uint8Array.from(atob(clean.replace(/=+$/, '')), c => c.charCodeAt(0));
};
export const utf8 = text => new TextEncoder().encode(text);
export const readUtf8 = (bytes, what = 'The result') => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error(`${what} is not readable text. It may be a picture or another kind of file.`); }
};
