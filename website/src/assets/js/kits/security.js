// Passwords, secrets, encryption, keys and redaction. Everything happens on this device.
import { tool, textTool, area, line, num, range, sel, check, file, password, whole, plural, lines, pick, shuffle, randomBelow, randomBytes, toHex, toBase64, fromBase64, utf8, readUtf8 } from './f.js';
import { base32, unbase32, decodeJwt, jwtReport, fromAlphabet, SAMPLE_JWT } from './dev-encode.js';
import { seal, unseal, packFile, unpackFile, totp, sshPair, generate, pem, FINDERS, redact } from './secrets.js';
import { lib } from './lib.js';
import { el, field, size } from '../ui.js';

const sec = (id, icon, name, desc, more) => tool(id, 'security', icon, name, desc, more);

/* generators */
const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?' };
const LOOKALIKE = /[Il1O0o|]/g;
const bits = n => `${Math.floor(n)} bits`;
const strength = n => n >= 100 ? 'Very strong' : n >= 75 ? 'Strong' : n >= 55 ? 'Reasonable' : n >= 40 ? 'Weak' : 'Very weak';
const count = (value = 1) => num('count', 'How many', value);
const many = (v, make) => Array.from({ length: whole(v.count, 'how many', 1, 500) }, make);
const listed = (values, entropy, name, extra = []) => ({ rows: [['Strength', strength(entropy)], ['Randomness in each', bits(entropy)], ...extra], text: values.join('\n'), name, short: values.length === 1 });
const anew = { button: 'Make new', fileName: 'secrets.txt' };

export function makePassword(length, sets) {
  const all = sets.join('');
  const chars = [...sets.map(s => pick([...s])), ...Array.from({ length: length - sets.length }, () => pick([...all]))];
  return shuffle(chars).join('');
}

const KINDS = { alnum: ['Letters and digits', SETS.upper + SETS.lower + SETS.digits], lower: ['Small letters and digits', SETS.lower + SETS.digits], letters: ['Letters only', SETS.upper + SETS.lower], hex: ['Hex', '0123456789abcdef'], base58: ['No look-alikes (Base58)', '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'], url: ['Safe in web addresses', SETS.upper + SETS.lower + SETS.digits + '-_'], print: ['Every keyboard symbol', SETS.upper + SETS.lower + SETS.digits + SETS.symbols], custom: ['My own characters', ''] };

const obvious = pin => /^(\d)\1+$/.test(pin) || '0123456789012345678901234567890'.includes(pin) || '987654321098765432109876543210'.includes(pin) || /^(\d\d)\1+$/.test(pin) || (pin.length === 4 && /^(19|20)\d\d$/.test(pin));

/* keys */
const KEYS = {
  ed25519: ['Ed25519 (signing)', { name: 'Ed25519' }, ['sign', 'verify']],
  p256: ['ECDSA P-256 (signing)', { name: 'ECDSA', namedCurve: 'P-256' }, ['sign', 'verify']],
  p384: ['ECDSA P-384 (signing)', { name: 'ECDSA', namedCurve: 'P-384' }, ['sign', 'verify']],
  x25519: ['X25519 (key agreement)', { name: 'X25519' }, ['deriveBits']],
  ecdh: ['ECDH P-256 (key agreement)', { name: 'ECDH', namedCurve: 'P-256' }, ['deriveBits']],
};
const rsa = (size, name = 'RSA-OAEP') => ({ name, modulusLength: size, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' });
const keyFile = (name, text) => ({ name, blob: new Blob([text], { type: 'text/plain' }) });
async function keyPair(algorithm, uses, format) {
  const pair = await generate(algorithm, uses);
  if (format === 'jwk') {
    const [pub, priv] = await Promise.all([pair.publicKey, pair.privateKey].map(async k => `${JSON.stringify(await crypto.subtle.exportKey('jwk', k), null, 2)}\n`));
    return { public: pub, private: priv, names: ['public.jwk.json', 'private.jwk.json'] };
  }
  return { public: pem('PUBLIC KEY', await crypto.subtle.exportKey('spki', pair.publicKey)), private: pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey)), names: ['public.pem', 'private.pem'] };
}
const KEEP = 'Keep the private key to yourself. It is not saved here: leave the page and it is gone.';
const keyResult = k => ({ text: `${k.public}\n${k.private}`, name: 'key-pair.txt', files: [{ ...keyFile(k.names[0], k.public), note: 'Public, safe to share' }, { ...keyFile(k.names[1], k.private), note: 'Private, keep secret' }], zipName: 'keys.zip', after: KEEP });
const asked = { manual: true, button: 'Generate key pair', resultTitle: 'Keys' };
const FORMATS = sel('format', 'Format', [['pem', 'PEM'], ['jwk', 'JWK (JSON)']]);

/* encryption */
const MAX_FILE = 400e6;
const FORMAT = 'AES-256-GCM, with the key stretched from your password (PBKDF2-SHA256, 600,000 rounds). The result opens only here: other programs do not know this format. A forgotten password cannot be recovered.';
const twice = () => [password('password', 'Password'), password('again', 'The same password again')];
const confirmed = v => {
  if (!v.password) throw new Error('Enter a password.');
  if (v.password !== v.again) throw new Error('The two passwords are different.');
  return v.password;
};
const locked = { manual: true, needsInput: true };

/* one-time codes */
export function readSecret(text) {
  const t = text.trim();
  if (!t) throw new Error('Enter a secret, or make a new one.');
  if (!/^otpauth:/i.test(t)) return { secret: unbase32(t) };
  let url;
  try { url = new URL(t); } catch { throw new Error('That otpauth address cannot be read.'); }
  if (url.host.toLowerCase() !== 'totp') throw new Error('Only time-based (totp) addresses work here.');
  const p = url.searchParams, algorithm = (p.get('algorithm') || 'SHA1').toUpperCase().replace(/^SHA-?/, 'SHA-');
  return { secret: unbase32(p.get('secret') || ''), digits: Number(p.get('digits')) || 6, period: Number(p.get('period')) || 30, algorithm, label: decodeURIComponent(url.pathname.slice(1)) };
}
function authenticator(root) {
  const input = el('input', { class: 'input mono', type: 'text', value: base32(randomBytes(20), false), autocomplete: 'off', spellcheck: 'false', 'data-id': 'secret' });
  const choose = (id, choices) => el('select', { class: 'input', 'data-id': id }, ...choices.map(([v, t]) => el('option', { value: v }, t)));
  const digits = choose('digits', [[6, '6'], [8, '8']]), period = choose('period', [[30, '30 seconds'], [60, '60 seconds']]), algorithm = choose('algorithm', [['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512']]);
  const code = el('div', { class: 'big-clock code-clock', 'data-headline': true }), left = el('p', { class: 'hint center' }), next = el('p', { class: 'hint center' }), status = el('p', { class: 'status', role: 'status' });
  const bar = el('progress', { max: 1, value: 0, 'aria-label': 'Time left for this code' });
  const copy = el('button', { class: 'button button-solid', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(code.textContent); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy code'; }, 1200); } catch {} } }, 'Copy code');
  let shown = '';
  async function tick() {
    try {
      const read = readSecret(input.value);
      const o = { digits: read.digits || +digits.value, period: read.period || +period.value, algorithm: read.algorithm || algorithm.value };
      if (read.digits) { digits.value = o.digits; period.value = o.period; algorithm.value = o.algorithm; }
      if (!read.secret.length) throw new Error('The secret is empty.');
      const now = Date.now() / 1000, remaining = o.period - now % o.period;
      const state = `${input.value}|${o.digits}|${o.period}|${o.algorithm}|${Math.floor(now / o.period)}`;
      if (state !== shown) {
        const [a, b] = await Promise.all([totp(read.secret, now, o), totp(read.secret, now + o.period, o)]);
        shown = state; code.textContent = a; next.textContent = `Next: ${b}`;
      }
      bar.value = remaining / o.period; left.textContent = `${read.label ? `${read.label}. ` : ''}Changes in ${Math.ceil(remaining)} s`;
      status.textContent = ''; copy.disabled = false;
    } catch (error) { shown = ''; code.textContent = '– – –'; left.textContent = next.textContent = ''; bar.value = 0; copy.disabled = true; status.textContent = error.message; status.dataset.error = ''; }
  }
  root.append(el('div', { class: 'work' },
    el('section', { class: 'box' }, el('h2', {}, 'Secret'), field('Secret (Base32) or otpauth:// address', input),
      el('div', { class: 'options' }, field('Digits', digits), field('New code every', period), field('Method', algorithm)),
      el('div', { class: 'row' }, el('button', { class: 'button', type: 'button', onclick: () => { input.value = base32(randomBytes(20), false); tick(); } }, 'New secret')),
      el('p', { class: 'hint' }, 'The secret is not stored. Anyone who has it can make the same codes.')),
    el('section', { class: 'box' }, el('h2', {}, 'Code'), status, code, bar, left, next, el('div', { class: 'row center' }, copy))));
  for (const c of [input, digits, period, algorithm]) c.addEventListener('input', tick);
  tick();
  setInterval(tick, 500);
}

/* redaction */
const KIND_LIST = [...new Map(FINDERS.map(([k, label]) => [k, label]))];
const NOTE = [
  'Meeting notes', 'Ask Asha (asha@example.com, +44 20 7946 0958) about the invoice.', 'Card on file: 4242 4242 4242 4242', 'Pay to GB82 WEST 1234 5698 7654 32.', 'The test server is 192.168.1.24.',
].join('\n');

export default [
  sec('password-generator', 'key-round', 'Password generator', 'Random passwords made on this device.', {
    ...anew,
    fields: [range('length', 'Length', 20, 4, 128, 1, { limit: 256 }), count(1), check('lower', 'Small letters', true), check('upper', 'Capital letters', true), check('digits', 'Digits', true), check('symbols', 'Symbols', true), check('clear', 'Leave out look-alikes (l 1 I O 0)')],
    run: v => {
      let sets = Object.keys(SETS).filter(k => v[k]).map(k => v.clear ? SETS[k].replace(LOOKALIKE, '') : SETS[k]);
      if (!sets.length) throw new Error('Switch on at least one kind of character.');
      const length = whole(v.length, 'the length', 4, 256);
      return listed(many(v, () => makePassword(length, sets)), length * Math.log2(sets.join('').length), 'passwords.txt');
    },
  }),
  sec('passphrase-generator', 'book-key', 'Passphrase generator', 'Passwords made of ordinary words, easier to type and remember.', {
    ...anew,
    fields: [range('words', 'Words', 6, 3, 20), count(3), sel('join', 'Between the words', [['-', 'Hyphen'], [' ', 'Space'], ['.', 'Dot'], ['_', 'Underscore'], ['', 'Nothing']]), check('caps', 'Capital first letters'), check('digit', 'Add a number')],
    run: async v => {
      const { wordlist } = await lib('words');
      const n = whole(v.words, 'the number of words', 3, 20);
      const make = () => {
        const words = Array.from({ length: n }, () => pick(wordlist)).map(w => v.caps ? w[0].toUpperCase() + w.slice(1) : w);
        if (v.digit) words[randomBelow(n)] += randomBelow(10);
        return words.join(v.join);
      };
      return listed(many(v, make), n * Math.log2(wordlist.length) + (v.digit ? Math.log2(10 * n) : 0), 'passphrases.txt', [['Word list', `${wordlist.length.toLocaleString('en-US')} English words (BIP39)`]]);
    },
  }),
  sec('random-string', 'case-sensitive', 'Random string generator', 'Random text from the characters you choose.', {
    ...anew,
    fields: [range('length', 'Length', 32, 1, 256, 1, { limit: 4096 }), count(5), sel('kind', 'Characters', Object.entries(KINDS).map(([k, [n]]) => [k, n])), line('custom', 'My own characters', '', { placeholder: 'Used when chosen above' })],
    run: v => {
      const alphabet = [...new Set([...(v.kind === 'custom' ? v.custom : KINDS[v.kind][1])])].join('');
      if ([...alphabet].length < 2) throw new Error('Give at least two different characters.');
      const length = whole(v.length, 'the length', 1, 4096);
      return listed(many(v, () => fromAlphabet(alphabet, length)), length * Math.log2([...alphabet].length), 'strings.txt');
    },
  }),
  sec('secret-generator', 'key-square', 'Secret key generator', 'Long random keys for apps, sessions and APIs.', {
    ...anew,
    fields: [sel('size', 'Strength', [[128, '128-bit'], [192, '192-bit'], [256, '256-bit'], [384, '384-bit'], [512, '512-bit']], 256), sel('as', 'Written as', [['base64url', 'Base64, web safe'], ['base64', 'Base64'], ['hex', 'Hex'], ['base32', 'Base32']]), count(3), line('prefix', 'Name, to write .env lines (optional)', '', { placeholder: 'SESSION_SECRET' })],
    run: v => {
      const write = { hex: toHex, base32: b => base32(b, false), base64: toBase64, base64url: b => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }[v.as];
      const name = v.prefix.trim().replace(/[^A-Za-z0-9_]+/g, '_');
      const values = many(v, () => write(randomBytes(v.size / 8)));
      return listed(name ? values.map((x, i) => `${name}${i ? `_${i + 1}` : ''}=${x}`) : values, Number(v.size), name ? 'secrets.env' : 'secrets.txt');
    },
  }),
  sec('random-hex', 'hash', 'Random hex generator', 'Random hexadecimal strings of any length.', {
    ...anew,
    fields: [range('length', 'Characters', 32, 1, 256, 1, { limit: 4096 }), count(5), check('upper', 'Capital letters')],
    run: v => { const length = whole(v.length, 'the length', 1, 4096); return listed(many(v, () => { const s = toHex(randomBytes(Math.ceil(length / 2))).slice(0, length); return v.upper ? s.toUpperCase() : s; }), length * 4, 'hex.txt'); },
  }),
  sec('random-base64', 'binary', 'Random Base64 generator', 'Random bytes written as Base64.', {
    ...anew,
    fields: [num('bytes', 'Bytes', 32), count(5), check('url', 'Web safe, without padding')],
    run: v => { const n = whole(v.bytes, 'the number of bytes', 1, 4096); return listed(many(v, () => { const s = toBase64(randomBytes(n)); return v.url ? s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : s; }), n * 8, 'base64.txt'); },
  }),
  sec('pin-generator', 'grip', 'PIN generator', 'Random number codes, without the obvious ones.', {
    ...anew,
    fields: [range('length', 'Digits', 6, 3, 32), count(5), check('skip', 'Skip easy ones such as 1111, 1234 or 1212', true)],
    run: v => {
      const length = whole(v.length, 'the number of digits', 3, 32);
      const make = () => { let pin; do pin = fromAlphabet(SETS.digits, length); while (v.skip && obvious(pin)); return pin; };
      return { rows: [['Possible codes', `about ${(10 ** length).toLocaleString('en-US')}`]], text: many(v, make).join('\n'), name: 'pins.txt', after: 'A short PIN is only safe where wrong guesses are limited.' };
    },
  }),

  sec('encrypt-text', 'lock', 'Encrypt text', 'Lock a message with a password.', {
    ...locked, button: 'Encrypt', help: FORMAT,
    fields: [area('text', 'Message', '', { prose: true, rows: 9 }), ...twice()],
    run: async v => {
      if (!v.text) throw new Error('Type the message to encrypt.');
      const sealed = await seal(utf8(v.text), confirmed(v));
      return { text: toBase64(sealed).replace(/.{1,76}/g, '$&\n').trim(), name: 'message.ssenc.txt', after: 'Send this to someone, and tell them the password another way. They open it with Decrypt text.' };
    },
  }),
  sec('decrypt-text', 'lock-open', 'Decrypt text', 'Open a message that was encrypted here.', {
    ...locked, button: 'Decrypt',
    fields: [area('text', 'Encrypted message', '', { rows: 9 }), password('password', 'Password')],
    run: async v => {
      if (!v.text.trim()) throw new Error('Paste the encrypted message.');
      let bytes;
      try { bytes = fromBase64(v.text); } catch { throw new Error('That does not look like a whole encrypted message.'); }
      return { text: readUtf8(await unseal(bytes, v.password), 'What was inside'), name: 'message.txt' };
    },
  }),
  sec('encrypt-file', 'file-lock-2', 'Encrypt file', 'Lock any file with a password.', {
    ...locked, button: 'Encrypt', help: FORMAT, accept: '',
    fields: [file('files', 'Drop a file to lock', ''), ...twice()],
    run: async v => {
      const f = v.files, pass = confirmed(v);
      if (f.size > MAX_FILE) throw new Error(`${f.name} is ${size(f.size)}. A browser can safely handle up to ${size(MAX_FILE)}.`);
      const sealed = await seal(packFile(f.name, new Uint8Array(await f.arrayBuffer())), pass);
      return { files: [{ name: `${f.name}.ssenc`, blob: new Blob([sealed], { type: 'application/octet-stream' }) }], after: 'The original file is unchanged. Open the locked copy with Decrypt file.' };
    },
  }),
  sec('decrypt-file', 'file-key-2', 'Decrypt file', 'Open a file that was encrypted here.', {
    ...locked, button: 'Decrypt', accept: '.ssenc',
    fields: [file('files', 'Drop a .ssenc file', ''), password('password', 'Password')],
    run: async v => {
      if (v.files.size > MAX_FILE + 2000) throw new Error('That file is too large to open in a browser.');
      const { name, data } = unpackFile(await unseal(new Uint8Array(await v.files.arrayBuffer()), v.password));
      return { files: [{ name, blob: new Blob([data], { type: 'application/octet-stream' }), note: size(data.length) }] };
    },
  }),

  sec('totp-generator', 'timer-reset', 'One-time code generator', 'The six-digit codes an authenticator app would show.', { mount: authenticator }),

  sec('key-pair-generator', 'key', 'Key pair generator', 'Public and private keys for signing or agreeing on secrets.', {
    ...asked,
    fields: [sel('type', 'Key type', Object.entries(KEYS).map(([k, [n]]) => [k, n])), FORMATS],
    run: async v => keyResult(await keyPair(KEYS[v.type][1], KEYS[v.type][2], v.format)),
  }),
  sec('rsa-key-generator', 'key-round', 'RSA key generator', 'RSA public and private keys in PEM or JWK.', {
    ...asked,
    fields: [sel('size', 'Size', [[2048, '2048-bit'], [3072, '3072-bit'], [4096, '4096-bit (slower)']], 3072), sel('use', 'Used for', [['RSA-OAEP', 'Encryption'], ['RSASSA-PKCS1-v1_5', 'Signatures']]), FORMATS],
    run: async v => keyResult(await keyPair(rsa(Number(v.size), v.use), v.use === 'RSA-OAEP' ? ['encrypt', 'decrypt'] : ['sign', 'verify'], v.format)),
  }),
  sec('ssh-key-generator', 'square-terminal', 'SSH key generator', 'A new SSH key in the format OpenSSH reads.', {
    ...asked,
    fields: [sel('type', 'Key type', [['ed25519', 'Ed25519 (recommended)'], ['rsa-3072', 'RSA 3072'], ['rsa-4096', 'RSA 4096 (slower)']]), line('comment', 'Comment', 'me@my-computer')],
    help: 'The private key is not protected by a passphrase. After saving it, run ssh-keygen -p -f followed by the file name to add one.',
    run: async v => {
      const k = await sshPair(v.type, v.comment.trim().replace(/[\r\n]+/g, ' '));
      return { rows: [['Fingerprint', k.fingerprint]], text: `${k.public}\n${k.private}`, name: 'ssh-keys.txt', files: [{ ...keyFile(`${k.file}.pub`, k.public), note: 'Public: add this to the server' }, { ...keyFile(k.file, k.private), note: 'Private: keep secret, set permissions to 600' }], zipName: 'ssh-keys.zip', after: KEEP };
    },
  }),

  textTool('text-redactor', 'security', 'square-dashed-bottom', 'Text redactor', 'Black out email addresses, numbers and other private details.', NOTE, (text, v) => {
    const kinds = KIND_LIST.map(([k]) => k).filter(k => v[k]);
    const words = v.words.split(/[,\n]/).map(w => w.trim()).filter(Boolean);
    const out = redact(text, { kinds, words, style: v.style });
    const tally = [['word', 'Your own words'], ...KIND_LIST].map(([k, label]) => [label, out.found.filter(f => f.kind === k).length]).filter(([, n]) => n);
    return { headline: [out.found.length, out.found.length === 1 ? 'item hidden' : 'items hidden'], rows: tally, text: out.text, name: 'redacted.txt', after: 'Automatic matching misses things, such as names and street addresses. Read the result before sharing it.' };
  }, {
    accept: '.txt,.md,.csv,.log,.json,text/*', prose: true,
    fields: [sel('style', 'Replace with', [['block', 'Black blocks'], ['label', 'A label such as [EMAIL]'], ['last4', 'Keep the last four digits']]), ...KIND_LIST.map(([k, label]) => check(k, label, k !== 'link')), line('words', 'Also hide these words (separate with commas)', '', { wide: true })],
  }),
  sec('jwt-inspect', 'scan-search', 'Token inspector', 'Look inside a JSON Web Token and see whether it is still valid.', {
    fields: [area('token', 'Token', SAMPLE_JWT, { rows: 7 })],
    help: 'This reads a token without checking its signature. To check an HS signature, use the JWT decoder.',
    run: async ({ token }) => {
      const t = decodeJwt(token), now = Date.now() / 1000, p = t.payload;
      const state = p.exp !== undefined && p.exp < now ? ['Expired', 'past its expiry time'] : p.nbf !== undefined && p.nbf > now ? ['Not yet valid', 'its start time is in the future'] : p.exp !== undefined ? ['In date', 'not yet expired'] : ['No expiry', 'it never expires by itself'];
      const report = await jwtReport({ token, secret: '' });
      const claims = Object.entries(p).map(([k, value]) => [k, typeof value === 'object' ? JSON.stringify(value) : String(value)]);
      const warnings = String(t.header.alg).toLowerCase() === 'none' ? 'This token is not signed at all. A server should refuse it.' : '';
      return { headline: state, note: warnings || undefined, rows: report.rows.filter(r => r[0] !== 'Signature'), table: { head: ['Claim', 'Value'], rows: claims }, text: report.text, name: 'token.json', mime: 'application/json' };
    },
  }),
];
