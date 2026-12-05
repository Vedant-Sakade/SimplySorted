// The standard PDF password lock, both ways. Opens RC4 and AES locks of every revision,
// and writes the current one (AES-256, revision 6, from PDF 2.0).
import { md5 } from './md5.js';
import { pdfLib } from './pdfcore.js';
import { randomBytes } from './f.js';

const bytesOf = hex => Uint8Array.from(hex.match(/../g) || [], h => parseInt(h, 16));
const hexOf = data => Array.from(data, b => b.toString(16).padStart(2, '0')).join('');
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const little = n => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n | 0, true); return b; };
const PAD = bytesOf('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a');
const ZERO = new Uint8Array(16), NONE = new Uint8Array(0);

export function rc4(key, data) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  const out = new Uint8Array(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

const sha = async (bits, data) => new Uint8Array(await crypto.subtle.digest(`SHA-${bits}`, data));
const aesKey = raw => crypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['encrypt', 'decrypt']);
const cbc = async (key, iv, data) => new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, data));
// Web Crypto always adds or expects padding; these two work on whole blocks without it.
const lockBlocks = async (key, iv, data) => (await cbc(key, iv, data)).slice(0, data.length);
async function openBlocks(key, iv, data) {
  const tail = await cbc(key, data.slice(-16), NONE);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, join(data, tail)));
}
async function openAes(raw, data) {
  const whole = Math.floor((data.length - 16) / 16) * 16;
  if (whole <= 0) return NONE;
  const plain = await openBlocks(await aesKey(raw), data.slice(0, 16), data.slice(16, 16 + whole));
  const pad = plain[plain.length - 1];
  return pad >= 1 && pad <= 16 ? plain.slice(0, -pad) : plain;
}

// The slow hash of revision 6 (and the single SHA-256 of revision 5).
export async function hardHash(password, salt, extra, revision) {
  let k = await sha(256, join(password, salt, extra));
  if (revision < 6) return k;
  for (let round = 0, last = 0; round < 64 || last > round - 32; round++) {
    const unit = join(password, k, extra), block = new Uint8Array(unit.length * 64);
    for (let i = 0; i < 64; i++) block.set(unit, i * unit.length);
    const e = await lockBlocks(await aesKey(k.slice(0, 16)), k.slice(16, 32), block);
    let sum = 0;
    for (let i = 0; i < 16; i++) sum += e[i];
    k = await sha([256, 384, 512][sum % 3], e);
    last = e[e.length - 1];
  }
  return k.slice(0, 32);
}
const modernPassword = text => new TextEncoder().encode(String(text).normalize('NFKC')).slice(0, 127);

/* revisions 2 to 4 */
const padded = pwd => join(pwd, PAD).slice(0, 32);
function oldKey(p, entry) {
  const { R, n, O, P, id, meta } = p;
  let h = md5(join(entry, O.slice(0, 32), little(P), id, R >= 4 && !meta ? new Uint8Array(4).fill(255) : NONE));
  if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h.slice(0, n));
  return h.slice(0, n);
}
function oldCheck(p, key) {
  if (p.R === 2) return same(rc4(key, PAD), p.U.slice(0, 32));
  let h = rc4(key, md5(join(PAD, p.id)));
  for (let i = 1; i <= 19; i++) h = rc4(key.map(b => b ^ i), h);
  return same(h.slice(0, 16), p.U.slice(0, 16));
}
function oldFileKey(p, password) {
  const forms = [new TextEncoder().encode(password)];
  if ([...password].every(c => c.charCodeAt(0) < 256) && /[^\x00-\x7f]/.test(password)) forms.unshift(Uint8Array.from(password, c => c.charCodeAt(0)));
  for (const pwd of forms) {
    const direct = oldKey(p, padded(pwd));
    if (oldCheck(p, direct)) return { key: direct, role: 'user' };
    let h = md5(padded(pwd));
    if (p.R >= 3) for (let i = 0; i < 50; i++) h = md5(h);
    const k = h.slice(0, p.n);
    let user = p.O.slice(0, 32);
    if (p.R === 2) user = rc4(k, user); else for (let i = 19; i >= 0; i--) user = rc4(k.map(b => b ^ i), user);
    const key = oldKey(p, user);
    if (oldCheck(p, key)) return { key, role: 'owner' };
  }
  return null;
}
async function modernFileKey(p, password) {
  const pwd = modernPassword(password), U = p.U.slice(0, 48), O = p.O.slice(0, 48);
  if (same(await hardHash(pwd, U.slice(32, 40), NONE, p.R), U.slice(0, 32))) return { key: await openBlocks(await aesKey(await hardHash(pwd, U.slice(40, 48), NONE, p.R)), ZERO, p.UE), role: 'user' };
  if (same(await hardHash(pwd, O.slice(32, 40), U, p.R), O.slice(0, 32))) return { key: await openBlocks(await aesKey(await hardHash(pwd, O.slice(40, 48), U, p.R)), ZERO, p.OE), role: 'owner' };
  return null;
}

// Every string and stream inside one object, passed through a cipher.
async function walk(L, object, cipher) {
  if (object instanceof L.PDFString || object instanceof L.PDFHexString) return L.PDFHexString.of(hexOf(await cipher.string(object.asBytes())));
  if (object instanceof L.PDFArray) { for (let i = 0; i < object.size(); i++) object.set(i, await walk(L, object.get(i), cipher)); return object; }
  if (object instanceof L.PDFDict) {
    const signature = object.has(L.PDFName.of('ByteRange'));
    for (const [key, value] of object.entries()) if (!(signature && key === L.PDFName.of('Contents'))) object.set(key, await walk(L, value, cipher));
    return object;
  }
  if (object instanceof L.PDFRawStream) {
    await walk(L, object.dict, cipher);
    const type = object.dict.get(L.PDFName.of('Type')), filter = String(object.dict.get(L.PDFName.of('Filter')) ?? '');
    if (type === L.PDFName.of('XRef') || /\/Crypt\b/.test(filter) || (type === L.PDFName.of('Metadata') && !cipher.meta)) return object;
    return L.PDFRawStream.of(object.dict, await cipher.stream(object.contents));
  }
  return object;
}

// Parses a file, opening its packed object groups with `open` (or leaving them shut).
async function parse(L, bytes, open) {
  const { PDFParser, PDFObjectStreamParser } = L;
  const readHeader = PDFParser.prototype.parseIndirectObjectHeader, forStream = PDFObjectStreamParser.forStream;
  const parser = PDFParser.forBytesWithOptions(bytes, Infinity, false), context = parser.context, assign = context.assign;
  const packed = new Set();
  let current = null, inside = false;
  context.assign = (ref, object) => { assign.call(context, ref, object); if (inside) packed.add(ref); else packed.delete(ref); };
  PDFParser.prototype.parseIndirectObjectHeader = function () { current = readHeader.call(this); return current; };
  PDFObjectStreamParser.forStream = (raw, tick) => {
    const ref = current;
    return { parseIntoContext: async () => {
      const stream = await open?.(raw, ref);
      if (!stream) return;
      inside = true;
      try { await forStream(stream, tick).parseIntoContext(); } finally { inside = false; }
    } };
  };
  try { await parser.parseDocument(); }
  finally { PDFParser.prototype.parseIndirectObjectHeader = readHeader; PDFObjectStreamParser.forStream = forStream; delete context.assign; }
  return { context, packed };
}

function describe(L, context) {
  const entry = context.trailerInfo.Encrypt;
  if (!entry) return null;
  const dict = context.lookup(entry);
  if (!(dict instanceof L.PDFDict)) return null;
  const get = key => dict.lookup(L.PDFName.of(key));
  const number = (key, fallback) => get(key)?.asNumber?.() ?? fallback;
  const text = key => get(key)?.asBytes?.() ?? NONE;
  if (String(get('Filter')) !== '/Standard') throw new Error('This PDF uses a certificate or another special lock that cannot be opened with a password.');
  const V = number('V', 0), R = number('R', 0);
  if (![1, 2, 4, 5].includes(V) || R < 2 || R > 6) throw new Error('This PDF uses a kind of lock that is not supported.');
  const ids = context.trailerInfo.ID && context.lookup(context.trailerInfo.ID);
  const method = name => {
    if (V < 4) return 'rc4';
    const filter = String(get(name) ?? '/Identity');
    if (filter === '/Identity') return 'none';
    const cfm = String(get('CF')?.lookup(L.PDFName.of(filter.slice(1)))?.lookup(L.PDFName.of('CFM')));
    return cfm === '/AESV2' ? 'aes128' : cfm === '/AESV3' ? 'aes256' : cfm === '/V2' ? 'rc4' : 'none';
  };
  const p = { entry, V, R, n: V === 1 ? 5 : V === 4 ? 16 : V === 5 ? 32 : number('Length', 40) / 8, P: number('P', 0), O: text('O'), U: text('U'), OE: text('OE'), UE: text('UE'), id: ids?.lookup(0)?.asBytes?.() ?? NONE, meta: String(get('EncryptMetadata') ?? 'true') !== 'false' };
  p.streams = method('StmF'); p.strings = method('StrF');
  p.label = p.streams === 'aes256' ? 'AES, 256-bit' : p.streams === 'aes128' ? 'AES, 128-bit' : `RC4, ${p.n * 8}-bit`;
  return p;
}

function cipherFor(p, fileKey, ref) {
  const own = salt => md5(join(fileKey, Uint8Array.of(ref.objectNumber & 255, (ref.objectNumber >> 8) & 255, (ref.objectNumber >> 16) & 255, ref.generationNumber & 255, (ref.generationNumber >> 8) & 255), salt)).slice(0, Math.min(fileKey.length + 5, 16));
  const by = method => data => method === 'none' ? data : method === 'rc4' ? rc4(own(NONE), data) : method === 'aes128' ? openAes(own(new TextEncoder().encode('sAlT')), data) : openAes(fileKey, data);
  return { stream: by(p.streams), string: by(p.strings), meta: p.meta };
}

export const PERMS = [['print', 'Printing', 4 | 2048], ['copy', 'Copying text and pictures', 16], ['edit', 'Changing the document', 8], ['annotate', 'Adding comments', 32], ['forms', 'Filling in forms', 256], ['assemble', 'Adding, removing and turning pages', 1024]];
export const allowed = P => Object.fromEntries(PERMS.map(([key, , bit]) => [key, !!(P & (bit & -bit))]));
export const permissionBits = chosen => (PERMS.reduce((n, [key, , bit]) => chosen[key] ? n | bit : n, 0xFFFFF0C0 | 512)) | 0;

// What kind of lock a file has, without opening it. Null when it has none.
export async function lockOf(bytes) {
  const L = await pdfLib();
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw new Error('This file is not a PDF.');
  const { context } = await parse(L, bytes);
  return describe(L, context);
}

export async function unlock(bytes, password = '') {
  const L = await pdfLib();
  const found = await lockOf(bytes);
  if (!found) return null;
  let opened = found.R >= 5 ? await modernFileKey(found, '') : oldFileKey(found, '');
  const free = !!opened;
  const given = password ? (found.R >= 5 ? await modernFileKey(found, password) : oldFileKey(found, password)) : null;
  opened = given || opened;
  if (!opened) throw new Error(password ? 'That password is not right.' : 'This PDF needs its password to open. Type it in. A forgotten password cannot be recovered here.');
  const { context, packed } = await parse(L, bytes, async (raw, ref) => L.PDFRawStream.of(raw.dict, await cipherFor(found, opened.key, ref).stream(raw.contents)));
  const lock = context.trailerInfo.Encrypt;
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (ref === lock || packed.has(ref)) continue;
    const next = await walk(L, object, cipherFor(found, opened.key, ref));
    if (next !== object) context.assign(ref, next);
  }
  if (lock instanceof L.PDFRef) context.delete(lock);
  context.trailerInfo.Encrypt = undefined;
  if (!context.trailerInfo.Root || !context.lookup(context.trailerInfo.Root)) throw new Error('The file opened, but its contents are damaged.');
  return { bytes: await L.PDFWriter.forContext(context, Infinity).serializeToBuffer(), method: found.label, revision: found.R, permissions: found.P, free, matched: !!given, role: opened.role };
}

// A new AES-256 lock: its random file key, and its dictionary added to the document.
export async function newLock(L, context, { user, owner, permissions }) {
  const fileKey = randomBytes(32), userPwd = modernPassword(user), ownerPwd = modernPassword(owner || hexOf(randomBytes(24)));
  const [uCheck, uKey, oCheck, oKey] = [0, 1, 2, 3].map(() => randomBytes(8));
  const U = join(await hardHash(userPwd, uCheck, NONE, 6), uCheck, uKey);
  const UE = await lockBlocks(await aesKey(await hardHash(userPwd, uKey, NONE, 6)), ZERO, fileKey);
  const O = join(await hardHash(ownerPwd, oCheck, U, 6), oCheck, oKey);
  const OE = await lockBlocks(await aesKey(await hardHash(ownerPwd, oKey, U, 6)), ZERO, fileKey);
  const Perms = await lockBlocks(await aesKey(fileKey), ZERO, join(little(permissions), new Uint8Array(4).fill(255), new TextEncoder().encode('Tadb'), randomBytes(4)));
  const hex = data => L.PDFHexString.of(hexOf(data));
  const entry = context.register(context.obj({ Filter: 'Standard', V: 5, R: 6, Length: 256, P: permissions, EncryptMetadata: true, CF: { StdCF: { CFM: 'AESV3', AuthEvent: 'DocOpen', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF', U: hex(U), O: hex(O), UE: hex(UE), OE: hex(OE), Perms: hex(Perms) }));
  const id = randomBytes(16);
  context.trailerInfo.ID = context.obj([hex(id), hex(id)]);
  context.header = L.PDFHeader.forVersion(1, 7);
  context.lookup(context.trailerInfo.Root).set(L.PDFName.of('Extensions'), context.obj({ ADBE: { BaseVersion: '1.7', ExtensionLevel: 8 } }));
  return { fileKey, entry };
}

export async function lock(bytes, { user = '', owner = '', permissions = permissionBits(Object.fromEntries(PERMS.map(p => [p[0], true]))) }) {
  const L = await pdfLib();
  // Writing it out once without object groups leaves every stream in one plain form.
  const first = await L.PDFDocument.load(bytes, { updateMetadata: false });
  const plain = await first.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false });
  const { context } = await L.PDFDocument.load(plain, { updateMetadata: false });
  const objects = context.enumerateIndirectObjects();
  const { fileKey, entry } = await newLock(L, context, { user, owner, permissions });
  const key = await aesKey(fileKey);
  const seal = async data => { const iv = randomBytes(16); return join(iv, await cbc(key, iv, data)); };
  const cipher = { stream: seal, string: seal, meta: true };
  for (const [ref, object] of objects) {
    const next = await walk(L, object, cipher);
    if (next !== object) context.assign(ref, next);
  }
  context.trailerInfo.Encrypt = entry;
  return L.PDFWriter.forContext(context, Infinity).serializeToBuffer();
}
