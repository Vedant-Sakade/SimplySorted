// Formats and arithmetic behind the security tools. No page access, so tests can use all of it.
import { utf8, toBase64, fromBase64, randomBytes } from './f.js';

const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };

/* password encryption: "SSENC", version, rounds, salt, IV, then AES-256-GCM. The header is authenticated. */
export const ROUNDS = 600000;
const MAGIC = utf8('SSENC');
const HEADER = MAGIC.length + 1 + 4 + 16 + 12;
const keyFrom = async (password, salt, rounds, use) => crypto.subtle.deriveKey(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
  await crypto.subtle.importKey('raw', utf8(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, [use]);

export async function seal(data, password, rounds = ROUNDS) {
  if (!password) throw new Error('Enter a password.');
  const salt = randomBytes(16), iv = randomBytes(12);
  const head = join(MAGIC, new Uint8Array([1]), u32(rounds), salt, iv);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, await keyFrom(password, salt, rounds, 'encrypt'), data);
  return join(head, new Uint8Array(body));
}
export async function unseal(bytes, password) {
  if (bytes.length < HEADER + 16 || MAGIC.some((b, i) => bytes[i] !== b)) throw new Error('This was not encrypted by Simply Sorted, or part of it is missing.');
  if (bytes[5] !== 1) throw new Error('This was made by a newer version of the format.');
  if (!password) throw new Error('Enter the password.');
  const rounds = new DataView(bytes.buffer, bytes.byteOffset + 6, 4).getUint32(0);
  if (rounds < 1 || rounds > 5e6) throw new Error('This file asks for an unreasonable amount of work. It looks damaged.');
  const head = bytes.slice(0, HEADER), salt = head.slice(10, 26), iv = head.slice(26);
  const key = await keyFrom(password, salt, rounds, 'decrypt');
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: head }, key, bytes.slice(HEADER))); }
  catch { throw new Error('Wrong password, or the contents were changed.'); }
}
// A file keeps its name inside the encrypted part.
export const packFile = (name, data) => { const n = utf8(name).slice(0, 1000); return join(new Uint8Array([n.length >> 8, n.length & 255]), n, data); };
export function unpackFile(bytes) {
  const length = (bytes[0] << 8) | bytes[1];
  if (bytes.length < 2 + length) throw new Error('This holds a message, not a file. Use Decrypt text.');
  const name = new TextDecoder().decode(bytes.slice(2, 2 + length)).replace(/[\\/\x00-\x1f]/g, '_').replace(/^\.+/, '') || 'decrypted';
  return { name, data: bytes.slice(2 + length) };
}

/* one-time codes, RFC 6238 */
export async function totp(secret, seconds, { digits = 6, period = 30, algorithm = 'SHA-1' } = {}) {
  const counter = new Uint8Array(8), view = new DataView(counter.buffer), n = Math.floor(seconds / period);
  view.setUint32(0, Math.floor(n / 2 ** 32)); view.setUint32(4, n >>> 0);
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: algorithm }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const at = mac[mac.length - 1] & 15;
  const value = new DataView(mac.buffer).getUint32(at) & 0x7fffffff;
  return String(value % 10 ** digits).padStart(digits, '0');
}

/* SSH keys in the openssh-key-v1 layout */
const str = v => { const b = typeof v === 'string' ? utf8(v) : v; return join(u32(b.length), b); };
const mpint = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; const t = b.slice(i); return str(t[0] & 128 ? join(new Uint8Array([0]), t) : t); };
export const wrap = (base64, width) => base64.match(new RegExp(`.{1,${width}}`, 'g')).join('\n');
export const pem = (label, bytes) => `-----BEGIN ${label}-----\n${wrap(toBase64(new Uint8Array(bytes)), 64)}\n-----END ${label}-----\n`;

export async function sshPair(kind, comment = '') {
  const ed = kind === 'ed25519';
  const algorithm = ed ? { name: 'Ed25519' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: Number(kind.split('-')[1]), publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const pair = await generate(algorithm, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const f = name => fromBase64(jwk[name]);
  const type = ed ? 'ssh-ed25519' : 'ssh-rsa';
  const pub = ed ? join(str(type), str(f('x'))) : join(str(type), mpint(f('e')), mpint(f('n')));
  const secret = ed ? join(str(f('x')), str(join(f('d'), f('x')))) : join(mpint(f('n')), mpint(f('e')), mpint(f('d')), mpint(f('qi')), mpint(f('p')), mpint(f('q')));
  const check = randomBytes(4);
  let inner = join(check, check, str(type), secret, str(comment));
  const pad = (8 - inner.length % 8) % 8;
  inner = join(inner, new Uint8Array(Array.from({ length: pad }, (_, i) => i + 1)));
  const all = join(utf8('openssh-key-v1\0'), str('none'), str('none'), str(''), u32(1), str(pub), str(inner));
  const print = toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', pub))).replace(/=+$/, '');
  return {
    private: `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrap(toBase64(all), 70)}\n-----END OPENSSH PRIVATE KEY-----\n`,
    public: `${type} ${toBase64(pub)}${comment ? ` ${comment}` : ''}\n`,
    fingerprint: `SHA256:${print}`,
    file: ed ? 'id_ed25519' : 'id_rsa',
  };
}

export async function generate(algorithm, uses) {
  try { return await crypto.subtle.generateKey(algorithm, true, uses); }
  catch (error) {
    if (error?.name === 'NotSupportedError') throw new Error(`This browser cannot make ${algorithm.name} keys yet. Choose another key type, or update the browser.`);
    throw error;
  }
}

/* finding things that should not be shared */
const luhn = digits => [...digits].reverse().reduce((sum, d, i) => { let n = +d; if (i % 2) { n *= 2; if (n > 9) n -= 9; } return sum + n; }, 0) % 10 === 0;
const mod97 = iban => { const s = iban.replace(/ /g, ''); if (s.length < 15 || s.length > 34) return false; let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) { const v = parseInt(c, 36); r = (r * (v > 9 ? 100 : 10) + v) % 97; } return r === 1; };
const ipv6 = s => { if (!/^[0-9a-f:]+$/i.test(s) || s.includes(':::')) return false; const halves = s.split('::'); if (halves.length > 2) return false; const groups = halves.flatMap(h => h ? h.split(':') : []); return groups.every(g => g.length >= 1 && g.length <= 4) && (halves.length === 2 ? groups.length >= 2 && groups.length < 8 : groups.length === 8); };
// In order of priority: a stretch of text is claimed by the first rule that wants it.
export const FINDERS = [
  ['email', 'Email addresses', /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi],
  ['link', 'Web addresses', /\bhttps?:\/\/[^\s<>"')\]]+/gi],
  ['iban', 'IBANs', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, mod97],
  ['card', 'Payment card numbers', /(?<![\w.])\d(?:[ -]?\d){12,18}(?![\w])/g, s => luhn(s.replace(/\D/g, ''))],
  ['ip', 'IP addresses', /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w]|\.\d)/g],
  ['ip', 'IP addresses', /(?<![\w:.])[0-9a-f:]*:[0-9a-f]*:[0-9a-f:]*(?![\w:])/gi, ipv6],
  ['phone', 'Phone numbers', /(?<![\w.,/-])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,5}\)[ .-]?)?\d{2,12}(?:[ .-]\d{2,8}){0,4}(?![\w/-]|[.,]\d)/g,
    s => { const n = s.replace(/\D/g, '').length; return n >= 8 && n <= 15 && !/^\d{4}-\d{2}-\d{2}\b|^\d{1,2}[.-]\d{1,2}[.-]\d{4}$/.test(s) && (/^\+|\(/.test(s) || /\d[ .-]\d.*[ .-]\d/.test(s) || n === 10); }],
];
const TAGS = { email: 'EMAIL', link: 'LINK', iban: 'IBAN', card: 'CARD', ip: 'IP', phone: 'PHONE', word: 'HIDDEN' };
export function redact(text, { kinds, words = [], style = 'block' }) {
  const found = [];
  const claim = (kind, at, value) => { if (!found.some(f => at < f.at + f.value.length && f.at < at + value.length)) found.push({ kind, at, value }); };
  for (const word of words.filter(Boolean)) for (const m of text.matchAll(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'))) claim('word', m.index, m[0]);
  for (const [kind, , pattern, valid] of FINDERS) {
    if (!kinds.includes(kind)) continue;
    for (const m of text.matchAll(pattern)) { const value = kind === 'link' ? m[0].replace(/[.,;:!?]+$/, '') : m[0].trim(); if (!valid || valid(value)) claim(kind, m.index + m[0].indexOf(value), value); }
  }
  found.sort((a, b) => a.at - b.at);
  const hide = f => style === 'label' ? `[${TAGS[f.kind]}]`
    : style === 'last4' && ['card', 'iban', 'phone'].includes(f.kind) ? `•••• ${f.value.replace(/[^A-Z0-9]/gi, '').slice(-4)}`
    : '█████';
  let out = '', from = 0;
  for (const f of found) { out += text.slice(from, f.at) + hide(f); from = f.at + f.value.length; }
  return { text: out + text.slice(from), found };
}
