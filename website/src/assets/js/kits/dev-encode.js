// Developer tools: encoding, decoding, patterns, tokens and identifiers.
import { tool, textTool, area, line, num, sel, check, stamp, need, whole, plural, lines, randomBelow, randomBytes, toHex, toBase64, fromBase64, utf8, readUtf8 } from './f.js';
import { lineDiff } from './diff.js';
import { md5 } from './md5.js';

const code = (id, icon, name, desc, sample, run, more) => textTool(id, 'developer', icon, name, desc, sample, run, more);
const dev = (id, icon, name, desc, more) => tool(id, 'developer', icon, name, desc, more);
const way = (a = 'Encode', b = 'Decode', value = 'encode') => sel('way', 'Direction', [['encode', a], ['decode', b]], value);

/* Base64, Base32, hex and friends */
export const b64 = (text, urlSafe) => { const s = toBase64(utf8(text)); return urlSafe ? s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : s; };
export const unb64 = text => readUtf8(fromBase64(text.replace(/^data:[^,]*;base64,/, '')));
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes, pad = true) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } value &= (1 << bits) - 1; }
  if (bits) out += B32[(value << (5 - bits)) & 31];
  return pad ? out + '='.repeat((8 - out.length % 8) % 8) : out;
}
export function unbase32(text) {
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  let bits = 0, value = 0; const out = [];
  for (const c of clean) { const i = B32.indexOf(c); if (i < 0) throw new Error(`“${c}” is not a Base32 character.`); value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } value &= (1 << bits) - 1; }
  return new Uint8Array(out);
}
export function unhex(text) {
  const clean = text.replace(/0x|\\x|[\s:,;-]/gi, '');
  if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) throw new Error('Hex needs pairs of the digits 0 to 9 and A to F.');
  return Uint8Array.from(clean.match(/../g) || [], h => parseInt(h, 16));
}
const toBase = (bytes, radix, width) => [...bytes].map(b => b.toString(radix).padStart(width, '0'));
function fromBase(text, radix, width, pattern, name) {
  const clean = text.trim();
  if (!clean) return new Uint8Array();
  let parts = clean.split(/[\s,]+/);
  if (parts.length === 1 && parts[0].length > width && parts[0].length % width === 0) parts = parts[0].match(new RegExp(`.{${width}}`, 'g'));
  return Uint8Array.from(parts, p => { const clean = p.replace(/^0[box]/i, ''); const n = parseInt(clean, radix); if (!pattern.test(clean) || n > 255) throw new Error(`“${p}” is not a byte in ${name}.`); return n; });
}
const bytesTool = (id, icon, name, desc, radix, width, pattern, label) => code(id, icon, name, desc, 'Sorted!', (s, v) => v.way === 'encode'
  ? toBase(utf8(s), radix, width).join(v.gap === 'none' ? '' : ' ')
  : readUtf8(fromBase(s, radix, width, pattern, label)),
  { label: 'Text or numbers', fields: [way(`Text to ${label}`, `${label} to text`), sel('gap', 'Between bytes', [['space', 'Space'], ['none', 'Nothing']])] });

/* HTML entities */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', deg: '°', plusmn: '±', times: '×', divide: '÷', frac12: '½', frac14: '¼', frac34: '¾', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·', larr: '←', rarr: '→', uarr: '↑', darr: '↓', hearts: '♥', check: '✓', infin: '∞', ne: '≠', le: '≤', ge: '≥', micro: 'µ', para: '¶', iexcl: '¡', iquest: '¿', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ', ouml: 'ö', uuml: 'ü', auml: 'ä', szlig: 'ß', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', pi: 'π', sigma: 'σ', mu: 'μ', omega: 'ω', sum: '∑', radic: '√' };
const REVERSE = Object.fromEntries(Object.entries(NAMED).map(([k, v]) => [v, k]));
export const encodeEntities = (s, all) => [...s].map(c => '&<>"\''.includes(c) ? (c === "'" ? '&#39;' : `&${REVERSE[c]};`) : all && c.codePointAt(0) > 126 ? REVERSE[c] ? `&${REVERSE[c]};` : `&#${c.codePointAt(0)};` : c).join('');
export const decodeEntities = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e] ?? m;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n <= 0x10FFFF ? String.fromCodePoint(n) : m;
});

/* Morse */
const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', $: '...-..-', '@': '.--.-.' };
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
export const toMorse = s => { const skipped = new Set(); const text = lines(s).map(l => l.trim().toUpperCase().split(/\s+/).filter(Boolean).map(w => [...w].map(c => MORSE[c] ?? (skipped.add(c), null)).filter(Boolean).join(' ')).join(' / ')).join('\n'); return { text, skipped: [...skipped] }; };
export const fromMorse = s => lines(s).map(l => l.trim().replace(/[·•]/g, '.').replace(/[−–—_]/g, '-').split(/\s*[/|]\s*|\s{3,}/).map(w => w.split(/\s+/).filter(Boolean).map(c => { if (!UNMORSE[c]) throw new Error(`“${c}” is not a Morse letter.`); return UNMORSE[c]; }).join('')).join(' ')).join('\n');

/* regular expressions */
export function regex(pattern, flags) {
  const m = pattern.match(/^\/(.*)\/([a-z]*)$/s);
  try { return m ? new RegExp(m[1], m[2]) : new RegExp(pattern, flags); }
  catch (e) { throw new Error(`The pattern has a mistake: ${e.message.replace(/^Invalid regular expression: /, '')}`); }
}
export function matches(re, text, limit = 5000) {
  const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const out = [];
  for (const m of text.matchAll(all)) { out.push(m); if (out.length >= limit) break; }
  return out;
}
const flagsField = line('flags', 'Flags', 'g', { mono: true });
const patternField = value => line('pattern', 'Pattern', value, { mono: true, wide: true });
const LIBRARY = [
  ['Email address', String.raw`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`, 'asha@example.com'],
  ['Web address', String.raw`https?:\/\/[^\s/$.?#].[^\s]*`, 'https://example.com/page'],
  ['Date, year-month-day', String.raw`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`, '2026-12-05'],
  ['Time, 24 hour', String.raw`^([01]\d|2[0-3]):[0-5]\d$`, '17:45'],
  ['IPv4 address', String.raw`^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$`, '192.168.1.20'],
  ['Hex colour', String.raw`^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$`, '#26583f'],
  ['Slug', String.raw`^[a-z0-9]+(-[a-z0-9]+)*$`, 'my-first-post'],
  ['Whole number', String.raw`^-?\d+$`, '-42'],
  ['Decimal number', String.raw`^-?\d+(\.\d+)?$`, '3.14'],
  ['Strong password (8+, mixed)', String.raw`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$`, 'Sorted2026'],
  ['UUID', String.raw`^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, '3f1c2b9a-7d4e-4a2b-9c1d-5e6f7a8b9c0d'],
  ['Indian PIN code', String.raw`^[1-9]\d{5}$`, '411001'],
  ['US ZIP code', String.raw`^\d{5}(-\d{4})?$`, '94103-1234'],
  ['UK postcode', String.raw`^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$`, 'SW1A 1AA'],
  ['Phone, international', String.raw`^\+[1-9]\d{7,14}$`, '+442079460958'],
  ['Username', String.raw`^[a-zA-Z0-9_]{3,20}$`, 'tidy_ben'],
  ['Spaces at line ends', String.raw`[ \t]+$`, 'text   '],
  ['Repeated word', String.raw`\b(\w+)\s+\1\b`, 'the the'],
  ['HTML tag', String.raw`<\/?[a-z][^>]*>`, '<p class="a">'],
  ['Semantic version', String.raw`^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$`, '1.4.0-beta.2'],
];
export const library = LIBRARY;

/* tokens */
export function decodeJwt(token) {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3 && parts.length !== 5) throw new Error('A token has three parts separated by dots.');
  if (parts.length === 5) throw new Error('This token is encrypted (JWE). Its contents cannot be read without the key.');
  const read = (p, what) => { try { return JSON.parse(readUtf8(fromBase64(p))); } catch { throw new Error(`The ${what} part is not readable. Check that the whole token was copied.`); } };
  return { header: read(parts[0], 'header'), payload: read(parts[1], 'payload'), signature: parts[2], signed: `${parts[0]}.${parts[1]}` };
}
const HS = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };
export async function hmac(hash, secret, text) {
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(text)));
}
export async function signJwt(payload, secret, alg = 'HS256', extra = {}) {
  const part = o => b64(JSON.stringify(o), true);
  const body = `${part({ alg, typ: 'JWT', ...extra })}.${part(payload)}`;
  return `${body}.${toBase64(await hmac(HS[alg], utf8(secret), body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
const when = seconds => Number.isFinite(seconds) ? new Date(seconds * 1000).toLocaleString() : String(seconds);
export async function jwtReport({ token, secret }) {
  const t = decodeJwt(token);
  const rows = [['Algorithm', t.header.alg ?? 'missing']];
  const now = Date.now() / 1000;
  if (t.payload.iat !== undefined) rows.push(['Issued', when(t.payload.iat)]);
  if (t.payload.nbf !== undefined) rows.push(['Valid from', when(t.payload.nbf)]);
  if (t.payload.exp !== undefined) rows.push(['Expires', `${when(t.payload.exp)}${t.payload.exp < now ? ' (expired)' : ''}`]);
  if (secret) {
    if (!HS[t.header.alg]) rows.push(['Signature', `Only HS256, HS384 and HS512 can be checked here, not ${t.header.alg}.`]);
    else { const good = toBase64(await hmac(HS[t.header.alg], utf8(secret), t.signed)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); rows.push(['Signature', good === t.signature ? 'Matches this secret' : 'Does not match this secret']); }
  } else rows.push(['Signature', 'Not checked (no secret given)']);
  return { rows, text: JSON.stringify({ header: t.header, payload: t.payload }, null, 2), name: 'token.json', mime: 'application/json' };
}
export const SAMPLE_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI0MiIsIm5hbWUiOiJBc2hhIiwiaWF0IjoxNzY3MjI1NjAwfQ.aOLiYV0LQy7Hg1Fj1NdWbTxdhq0ERyXA2mKMN1n1ksM';

/* identifiers */
const hexed = h => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
export function uuid4() { const b = randomBytes(16); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; return hexed(toHex(b)); }
export function uuid7(ms = Date.now()) {
  const b = randomBytes(16);
  for (let i = 5, t = ms; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = b[6] & 15 | 112; b[8] = b[8] & 63 | 128;
  return hexed(toHex(b));
}
export const fromAlphabet = (alphabet, length) => { const a = [...alphabet]; return Array.from({ length }, () => a[randomBelow(a.length)]).join(''); };
const NANO = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';

/* time */
export function readTime(input) {
  const s = input.trim();
  if (!s || s.toLowerCase() === 'now') return new Date();
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s), digits = s.replace(/^-|\..*$/g, '').length;
    const ms = digits <= 11 ? n * 1000 : digits <= 14 ? n : digits <= 17 ? n / 1000 : n / 1e6;
    const d = new Date(ms); if (isNaN(d)) throw new Error('That number is outside the range of dates.'); return d;
  }
  const d = new Date(/^\d{4}-\d\d-\d\d$/.test(s) ? `${s}T00:00:00` : s);
  if (isNaN(d)) throw new Error('That is not a date or timestamp I can read.');
  return d;
}
export const ago = (d, now = new Date()) => {
  const secs = (d - now) / 1000, units = [['year', 31557600], ['month', 2629800], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  const [unit, size] = units.find(u => Math.abs(secs) >= u[1]) || units.at(-1);
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(secs / size), unit);
};
export const timeRows = d => [['Seconds', Math.floor(d / 1000)], ['Milliseconds', d.getTime()], ['ISO 8601 (UTC)', d.toISOString()], ['UTC', d.toUTCString()], ['Your time', d.toString()], ['Relative', ago(d)]];

export default [
  dev('regex-tester', 'regex', 'Regular expression tester', 'Try a pattern on sample text and see every match and group.', {
    fields: [area('text', 'Test text', 'Order A-102 shipped 2026-12-05.\nOrder B-77 shipped 2026-11-30.', { rows: 8 }), patternField(String.raw`(?<code>[A-Z]-\d+).*?(\d{4}-\d\d-\d\d)`), flagsField],
    run: v => {
      const found = matches(regex(v.pattern, v.flags), v.text);
      if (!found.length) return { headline: [0, 'matches'] };
      const names = found[0].groups ? Object.keys(found[0].groups) : [];
      const groups = found[0].length - 1;
      return { headline: [found.length, found.length === 1 ? 'match' : 'matches'], table: { head: ['#', 'At', 'Match', ...Array.from({ length: groups }, (_, i) => `Group ${i + 1}`), ...names], rows: found.map((m, i) => [i + 1, m.index, m[0], ...m.slice(1).map(x => x ?? ''), ...names.map(n => m.groups[n] ?? '')]), name: 'matches.csv' } };
    },
  }),
  dev('regex-library', 'book-open', 'Regular expression library', 'Ready patterns for common jobs, each with an example.', {
    fields: [line('q', 'Search', '', { placeholder: 'email, date…', wide: true })],
    run: ({ q }) => { const rows = LIBRARY.filter(r => r[0].toLowerCase().includes(q.trim().toLowerCase())); return rows.length ? { table: { head: ['For', 'Pattern', 'Example that matches'], rows, name: 'patterns.csv' } } : { note: 'Nothing matches that search.' }; },
  }),
  code('regex-escape', 'shield', 'Regex escape', 'Make any text safe to place inside a pattern.', 'price (USD): $4.50 [net]?', s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  code('regex-splitter', 'split', 'Regex splitter', 'Cut text apart wherever a pattern matches.', 'apples, pears;plums  |  figs', (s, v) => { const parts = s.split(regex(v.pattern, v.flags.replace('g', ''))).filter(p => p !== undefined && (!v.drop || p.trim() !== '')); return { rows: [['Pieces', parts.length]], text: parts.map(p => v.drop ? p.trim() : p).join('\n') }; },
    { fields: [patternField(String.raw`\s*[,;|]\s*`), flagsField, check('drop', 'Trim and drop empty pieces', true)] }),
  code('regex-match-extractor', 'filter', 'Regex match extractor', 'Pull out every match, or one group from each.', 'ids: A-102, B-77 and C-9001', (s, v) => {
    const found = matches(regex(v.pattern, v.flags), s);
    if (v.group > 0 && found.length && v.group >= found[0].length) throw new Error(`The pattern has no group ${v.group}.`);
    let out = found.map(m => m[v.group || 0] ?? '');
    if (v.unique) out = [...new Set(out)];
    return { rows: [['Matches', out.length]], text: out.join('\n') };
  }, { fields: [patternField(String.raw`[A-Z]-(\d+)`), flagsField, num('group', 'Group (0 = whole match)', 0), check('unique', 'Remove repeats')] }),
  dev('diff-checker', 'file-diff', 'Code diff checker', 'Compare two versions of some code line by line.', {
    fields: [area('a', 'Before', 'function add(a, b) {\n  return a + b\n}', { rows: 9 }), area('b', 'After', 'function add(a, b = 0) {\n  return a + b;\n}', { rows: 9 }), check('ignoreSpace', 'Ignore spacing'), check('ignoreCase', 'Ignore capitals')],
    run: v => lineDiff(v.a, v.b, v),
  }),

  dev('jwt-decoder', 'key-round', 'JWT decoder', 'Read what is inside a token and check its signature.', {
    fields: [area('token', 'Token', SAMPLE_JWT, { rows: 6 }), line('secret', 'Secret (optional, to check HS signatures)', '', { wide: true })],
    run: jwtReport,
  }),
  dev('jwt-generator', 'key-square', 'JWT generator', 'Sign a test token with HS256, HS384 or HS512.', {
    fields: [area('payload', 'Payload (JSON)', '{\n  "sub": "42",\n  "name": "Asha"\n}', { rows: 8 }), line('secret', 'Secret', 'change-this-test-secret', { wide: true }), sel('alg', 'Algorithm', Object.keys(HS)), num('hours', 'Expires after hours (optional)', 1)],
    help: 'For testing. Do not paste a secret that protects a live system unless you trust this device.',
    run: async v => {
      let payload; try { payload = JSON.parse(v.payload); } catch (e) { throw new Error(`The payload is not valid JSON: ${e.message}`); }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The payload has to be a JSON object.');
      if (!v.secret) throw new Error('Enter a secret.');
      const now = Math.floor(Date.now() / 1000);
      payload = { ...payload, iat: payload.iat ?? now, ...(v.hours > 0 ? { exp: payload.exp ?? now + Math.round(v.hours * 3600) } : {}) };
      return { text: await signJwt(payload, v.secret, v.alg), name: 'token.txt' };
    },
  }),

  code('base64', 'binary', 'Base64 encoder', 'Turn text into Base64.', 'Simply Sorted ✓', (s, v) => b64(s, v.url), { label: 'Text', fields: [check('url', 'Web-address safe')] }),
  code('base64-decode', 'binary', 'Base64 decoder', 'Turn Base64 back into text.', 'U2ltcGx5IFNvcnRlZCDinJM=', unb64, { label: 'Base64' }),
  code('url-encoder', 'link', 'URL encoder', 'Escape text so it can travel in a web address.', 'name=Asha Rao&city=São Paulo', (s, v) => v.scope === 'part' ? encodeURIComponent(s) : encodeURI(s), { label: 'Text', fields: [sel('scope', 'Encode', [['part', 'A single value'], ['whole', 'A whole address']])] }),
  code('url-decoder', 'unlink', 'URL decoder', 'Turn %20 and friends back into readable text.', 'name%3DAsha+Rao%26city%3DS%C3%A3o%20Paulo', (s, v) => { try { return decodeURIComponent(v.plus ? s.replace(/\+/g, ' ') : s); } catch { throw new Error('There is a % that is not followed by a valid code.'); } }, { label: 'Encoded text', fields: [check('plus', 'Read + as a space', true)] }),
  code('html-entities', 'code', 'HTML entity encoder', 'Escape characters that HTML would otherwise read as markup.', '<p title="a">Fish & chips © 2026</p>', (s, v) => encodeEntities(s, v.all), { label: 'Text', fields: [check('all', 'Also escape accented letters and symbols')] }),
  code('html-decode', 'code-xml', 'HTML entity decoder', 'Turn &amp; and &#169; back into characters.', '&lt;p&gt;Fish &amp; chips &copy; &#x32;026&lt;/p&gt;', decodeEntities, { label: 'Encoded text' }),
  code('hex-encoder', 'hexagon', 'Hex encoder', 'Show text as hexadecimal bytes.', 'Sorted ✓', (s, v) => toBase(utf8(s), 16, 2).map(h => v.upper ? h.toUpperCase() : h).join(v.gap === 'space' ? ' ' : v.gap === 'colon' ? ':' : ''), { label: 'Text', fields: [sel('gap', 'Between bytes', [['space', 'Space'], ['colon', 'Colon'], ['none', 'Nothing']]), check('upper', 'Capitals')] }),
  code('hex-decoder', 'hexagon', 'Hex decoder', 'Read hexadecimal bytes back as text.', '53 6f 72 74 65 64 20 e2 9c 93', s => readUtf8(unhex(s)), { label: 'Hex' }),
  bytesTool('binary-converter', 'binary', 'Binary converter', 'Switch between text and ones and zeros.', 2, 8, /^[01]{1,8}$/, 'binary'),
  bytesTool('octal-converter', 'hash', 'Octal converter', 'Switch between text and base eight bytes.', 8, 3, /^[0-7]{1,3}$/, 'octal'),
  code('ascii-converter', 'file-digit', 'ASCII converter', 'Switch between text and decimal character codes.', 'Sorted', (s, v) => {
    if (v.way === 'encode') { const bad = [...s].find(c => c.codePointAt(0) > 127); if (bad) throw new Error(`“${bad}” is not an ASCII character. Use the Unicode converter for it.`); return [...s].map(c => c.charCodeAt(0)).join(' '); }
    return s.trim().split(/[\s,]+/).filter(Boolean).map(p => { const n = Number(p); if (!/^\d+$/.test(p) || n > 127) throw new Error(`“${p}” is not an ASCII code (0 to 127).`); return String.fromCharCode(n); }).join('');
  }, { label: 'Text or codes', fields: [way('Text to codes', 'Codes to text')] }),
  code('unicode-converter', 'languages', 'Unicode escape converter', 'Switch between text and \\u escapes.', 'café ✓ 😀', (s, v) => {
    if (v.way === 'decode') return s.replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|U\+([0-9a-f]{4,6})/gi, (m, a, b, c, d) => { const n = parseInt(a || b || c || d, 16); return n <= 0x10FFFF ? String.fromCharCode(...(n > 0xFFFF ? [0xD800 + ((n - 0x10000) >> 10), 0xDC00 + ((n - 0x10000) & 1023)] : [n])) : m; });
    const escape = c => v.form === 'braces' ? `\\u{${c.codePointAt(0).toString(16)}}` : v.form === 'point' ? `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} ` : Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, '0')}`).join('');
    return [...s].map(c => !v.all && c.codePointAt(0) >= 32 && c.codePointAt(0) < 127 ? c : v.form !== 'point' && c === '\n' && !v.all ? c : escape(c)).join('').trimEnd();
  }, { label: 'Text or escapes', fields: [way('Text to escapes', 'Escapes to text'), sel('form', 'Escape style', [['u', '\\uXXXX'], ['braces', '\\u{X}'], ['point', 'U+XXXX']]), check('all', 'Escape plain letters too')] }),
  code('code-point-converter', 'list-ordered', 'Code point converter', 'List the Unicode numbers of your text, or build text from them.', 'A✓😀', (s, v) => {
    if (v.way === 'encode') return [...s].map(c => v.base === '10' ? String(c.codePointAt(0)) : `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
    return s.trim().split(/[\s,]+/).filter(Boolean).map(p => { const hex = /^(U\+|0x)/i.test(p) || v.base === '16' || /[a-f]/i.test(p); const body = p.replace(/^(U\+|0x)/i, ''); const n = parseInt(body, hex ? 16 : 10); if (!(hex ? /^[0-9a-f]+$/i : /^\d+$/).test(body) || n > 0x10FFFF) throw new Error(`“${p}” is not a code point.`); return String.fromCodePoint(n); }).join('');
  }, { label: 'Text or code points', fields: [way('Text to numbers', 'Numbers to text'), sel('base', 'Number style', [['16', 'U+ hexadecimal'], ['10', 'Decimal']])] }),
  code('base32-encoder', 'binary', 'Base32 encoder and decoder', 'Switch between text and Base32.', 'Sorted', (s, v) => v.way === 'encode' ? base32(utf8(s), v.pad) : readUtf8(unbase32(s)), { label: 'Text or Base32', fields: [way(), check('pad', 'Add = padding', true)] }),
  code('rot13', 'rotate-ccw', 'ROT13 and Caesar shift', 'Shift letters around the alphabet to hide spoilers.', 'The secret is in the soup.', (s, v) => { const n = ((Math.round(need(v.shift, 'the shift')) % 26) + 26) % 26; return s.replace(/[a-z]/gi, c => { const base = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - base + n) % 26 + base); }); }, { label: 'Text', fields: [num('shift', 'Shift by', 13)] }),
  code('morse-code', 'radio', 'Morse code translator', 'Translate text to dots and dashes and back.', 'SOS we are sorted', (s, v) => { if (v.way === 'decode') return fromMorse(s); const r = toMorse(s); return { text: r.text, note: r.skipped.length ? `No Morse code for: ${r.skipped.join(' ')}` : undefined }; }, { label: 'Text or Morse', fields: [way('Text to Morse', 'Morse to text')] }),
  code('unicode-inspector', 'scan-search', 'Unicode inspector', 'Look at every character, including the invisible ones.', 'Aé​✓😀', s => {
    const chars = [...s];
    const kinds = [['Letter', /\p{L}/u], ['Mark', /\p{M}/u], ['Digit', /\p{N}/u], ['Punctuation', /\p{P}/u], ['Symbol', /\p{S}/u], ['Space', /\p{Z}|\s/u], ['Hidden format', /\p{Cf}/u], ['Control', /\p{Cc}/u]];
    return { rows: [['Code points', chars.length], ['UTF-16 units', s.length], ['UTF-8 bytes', utf8(s).length]], table: { head: ['Character', 'Code point', 'UTF-8 bytes', 'Kind', 'Script'], rows: chars.slice(0, 2000).map(c => [/\p{C}|\p{Z}/u.test(c) ? '·' : c, `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`, toBase(utf8(c), 16, 2).join(' '), kinds.find(k => k[1].test(c))?.[0] ?? 'Other', ['Latin', 'Greek', 'Cyrillic', 'Arabic', 'Hebrew', 'Devanagari', 'Bengali', 'Tamil', 'Thai', 'Han', 'Hiragana', 'Katakana', 'Hangul'].find(n => new RegExp(`\\p{Script=${n}}`, 'u').test(c)) ?? '']), name: 'characters.csv' } };
  }, { label: 'Text' }),

  dev('hash-generator', 'fingerprint-pattern', 'Hash generator', 'MD5, SHA and HMAC fingerprints of a piece of text.', {
    fields: [area('text', 'Text', 'Simply Sorted', { rows: 6 }), line('key', 'HMAC key (optional)', '', { wide: true }), check('upper', 'Capitals')],
    help: 'MD5 and SHA-1 are fine for spotting accidents, not for security.',
    run: async v => {
      const data = utf8(v.text), rows = [];
      const show = bytes => v.upper ? toHex(bytes).toUpperCase() : toHex(bytes);
      if (!v.key) rows.push(['MD5', show(md5(data))]);
      for (const kind of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) rows.push([v.key ? `HMAC ${kind}` : kind, show(v.key ? await hmac(kind, utf8(v.key), v.text) : new Uint8Array(await crypto.subtle.digest(kind, data)))]);
      return { rows, text: rows.map(r => `${r[0]}: ${r[1]}`).join('\n'), name: 'hashes.txt' };
    },
  }),
  dev('uuid-generator', 'id-card', 'UUID generator', 'Make random (v4) or time-ordered (v7) identifiers in bulk.', {
    fields: [num('count', 'How many', 5), sel('version', 'Version', [['4', 'v4, random'], ['7', 'v7, time ordered']]), check('upper', 'Capitals'), check('bare', 'Without hyphens')], button: 'Make new ones',
    run: v => { whole(v.count, 'the count', 1, 5000); return Array.from({ length: v.count }, () => { let u = v.version === '7' ? uuid7() : uuid4(); if (v.bare) u = u.replace(/-/g, ''); return v.upper ? u.toUpperCase() : u; }).join('\n'); },
  }),
  dev('nanoid-generator', 'dices', 'Nano ID generator', 'Short random identifiers with your length and letters.', {
    fields: [num('size', 'Length', 21), num('count', 'How many', 5), sel('set', 'Characters', [['url', 'Letters, digits, - and _'], ['alnum', 'Letters and digits'], ['lower', 'Small letters and digits'], ['digits', 'Digits'], ['custom', 'My own']]), line('own', 'My own characters', 'ACDEFGHJKMNPQRTUVWXY34679')], button: 'Make new ones',
    run: v => {
      whole(v.size, 'the length', 2, 256); whole(v.count, 'the count', 1, 5000);
      const alphabet = v.set === 'url' ? NANO : v.set === 'alnum' ? NANO.replace(/[-_]/g, '') : v.set === 'lower' ? 'abcdefghijklmnopqrstuvwxyz0123456789' : v.set === 'digits' ? '0123456789' : [...new Set(v.own.replace(/\s/g, ''))].join('');
      if ([...alphabet].length < 2) throw new Error('Use at least two different characters.');
      return { rows: [['Randomness in each', `${Math.floor(v.size * Math.log2([...alphabet].length))} bits`]], text: Array.from({ length: v.count }, () => fromAlphabet(alphabet, v.size)).join('\n') };
    },
  }),
  dev('timestamp-converter', 'clock', 'Timestamp converter', 'Turn Unix time into dates and dates into Unix time.', {
    fields: [line('input', 'Timestamp or date', '1767225600', { wide: true, mono: true, placeholder: 'now, 1767225600 or 2026-01-01T00:00:00Z' })],
    run: v => ({ rows: timeRows(readTime(v.input)) }),
  }),
];
