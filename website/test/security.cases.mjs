import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { seal, unseal, packFile, unpackFile, totp, sshPair, redact, FINDERS } from '../src/assets/js/kits/secrets.js';
import { readSecret } from '../src/assets/js/kits/security.js';
import { unbase32 } from '../src/assets/js/kits/dev-encode.js';

export default async ({ test, call, assert }) => {
  const bytes = s => new TextEncoder().encode(s);
  const all = [...new Set(FINDERS.map(f => f[0]))];

  await test('totp-generator: RFC 6238 vectors', async () => {
    const seed = n => bytes('1234567890'.repeat(7).slice(0, n));
    const at = async (t, algorithm, n) => totp(seed(n), t, { digits: 8, algorithm });
    assert.equal(await at(59, 'SHA-1', 20), '94287082');
    assert.equal(await at(59, 'SHA-256', 32), '46119246');
    assert.equal(await at(59, 'SHA-512', 64), '90693936');
    assert.equal(await at(1111111109, 'SHA-1', 20), '07081804');
    assert.equal(await at(20000000000, 'SHA-1', 20), '65353130');
  });
  await test('totp-generator: otpauth address', () => {
    const r = readSecret('otpauth://totp/Shop%3Aasha?secret=GEZDGNBVGY3TQOJQ&digits=8&period=60&algorithm=SHA256');
    assert.deepEqual([r.digits, r.period, r.algorithm, r.label], [8, 60, 'SHA-256', 'Shop:asha']);
    assert.deepEqual(r.secret, unbase32('GEZDGNBVGY3TQOJQ'));
    assert.throws(() => readSecret('otpauth://hotp/x?secret=AAAA'), /time-based/);
  });

  await test('encrypt-text: round trip, wrong password, changed header', async () => {
    const out = await call('encrypt-text', { text: 'Meet at 4 · café', password: 'pass word', again: 'pass word' });
    const back = await call('decrypt-text', { text: out.text, password: 'pass word' });
    assert.equal(back.text, 'Meet at 4 · café');
    await assert.rejects(call('decrypt-text', { text: out.text, password: 'pass Word' }), /Wrong password/);
    const raw = await seal(bytes('x'), 'a', 1000);
    raw[9] ^= 1;
    await assert.rejects(unseal(raw, 'a'), /Wrong password|unreasonable/);
    await assert.rejects(unseal(bytes('hello there, this is not encrypted at all, no'), 'a'), /not encrypted by/);
    await assert.rejects(call('encrypt-text', { text: 'x', password: 'a', again: 'b' }), /different/);
  });
  await test('encrypt-file: name and bytes come back', async () => {
    const data = crypto.getRandomValues(new Uint8Array(5000));
    const f = new File([data], 'photo ü.bin');
    const locked = await call('encrypt-file', { files: f, password: 'p', again: 'p' });
    assert.equal(locked.files[0].name, 'photo ü.bin.ssenc');
    const open = await call('decrypt-file', { files: new File([locked.files[0].blob], 'x.ssenc'), password: 'p' });
    assert.equal(open.files[0].name, 'photo ü.bin');
    assert.deepEqual(new Uint8Array(await open.files[0].blob.arrayBuffer()), data);
    assert.equal(unpackFile(packFile('../../etc/passwd', data)).name.includes('/'), false);
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-keys-'));
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  for (const kind of ['ed25519', 'rsa-3072']) await test(`ssh-key-generator: ssh-keygen reads the ${kind} key`, async () => {
    const k = await sshPair(kind, 'test@simply-sorted');
    const f = path.join(dir, kind);
    fs.writeFileSync(f, k.private, { mode: 0o600 });
    fs.writeFileSync(`${f}.only.pub`, k.public);
    assert.equal(run('ssh-keygen', ['-y', '-f', f]).trim(), k.public.trim());
    assert.ok(run('ssh-keygen', ['-lf', `${f}.only.pub`]).includes(k.fingerprint));
    const note = path.join(dir, 'note.txt');
    fs.writeFileSync(note, 'signed');
    fs.rmSync(`${note}.sig`, { force: true });
    run('ssh-keygen', ['-Y', 'sign', '-f', f, '-n', 'file', note]);
    assert.ok(fs.existsSync(`${note}.sig`));
  });
  for (const [id, given] of [['rsa-key-generator', { size: 2048 }], ['key-pair-generator', { type: 'ed25519' }], ['key-pair-generator', { type: 'p256' }]]) await test(`${id}: openssl reads the ${given.type || 'RSA'} PEM`, async () => {
    const out = await call(id, given);
    const [pub, priv] = await Promise.all(out.files.map(f => f.blob.text()));
    const f = path.join(dir, `${id}-${given.type || 'rsa'}.pem`);
    fs.writeFileSync(f, priv, { mode: 0o600 });
    assert.ok(pub.startsWith('-----BEGIN PUBLIC KEY-----'));
    // Older openssl on macOS cannot read Ed25519; ssh-keygen above covers that curve.
    if (given.type !== 'ed25519') assert.equal(run('openssl', ['pkey', '-in', f, '-pubout']).trim(), pub.trim());
  });

  await test('password-generator: every kind appears, length kept', async () => {
    const out = await call('password-generator', { length: 8, count: 200 });
    for (const p of out.text.split('\n')) assert.ok(p.length === 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p), p);
    const clear = await call('password-generator', { length: 200, clear: true, symbols: false });
    assert.ok(!/[Il1O0o]/.test(clear.text));
  });
  await test('passphrase-generator: word count', async () => assert.equal((await call('passphrase-generator', { words: 5, count: 1 })).text.split('-').length, 5));
  await test('pin-generator: no easy codes', async () => {
    const pins = (await call('pin-generator', { length: 4, count: 500 })).text.split('\n');
    assert.ok(pins.every(p => /^\d{4}$/.test(p) && !['1234', '1111', '4321', '1212', '1999'].includes(p)));
  });
  await test('random-hex: odd length', async () => assert.match((await call('random-hex', { length: 7, count: 1 })).text, /^[0-9a-f]{7}$/));
  await test('secret-generator: env lines', async () => assert.match((await call('secret-generator', { prefix: 'API KEY', count: 2, as: 'hex' })).text, /^API_KEY=[0-9a-f]{64}\nAPI_KEY_2=[0-9a-f]{64}$/));
  await test('random-string: own characters', async () => assert.match((await call('random-string', { kind: 'custom', custom: 'ab', length: 20, count: 1 })).text, /^[ab]{20}$/));

  await test('text-redactor: finds each kind', () => {
    const text = 'a@b.co | 4242 4242 4242 4242 | 4242 4242 4242 4243 | GB82 WEST 1234 5698 7654 32 | 10.0.0.1 | 2001:db8::1 | +44 20 7946 0958 | (555) 123-4567';
    const got = Object.fromEntries(redact(text, { kinds: all }).found.map(f => [f.value, f.kind]));
    assert.equal(got['a@b.co'], 'email');
    assert.equal(got['4242 4242 4242 4242'], 'card');
    assert.equal(got['GB82 WEST 1234 5698 7654 32'], 'iban');
    assert.equal(got['10.0.0.1'], 'ip');
    assert.equal(got['2001:db8::1'], 'ip');
    assert.equal(got['+44 20 7946 0958'], 'phone');
    assert.equal(got['(555) 123-4567'], 'phone');
    assert.notEqual(got['4242 4242 4242 4243'], 'card');
  });
  await test('text-redactor: leaves ordinary writing alone', () => {
    const text = 'On 2026-12-05 at 12:30:45 we shipped version 1.3.4 of std::vector, 1,250,000 units, order 12345678, page 3 of 10.';
    assert.deepEqual(redact(text, { kinds: all }).found, []);
  });
  await test('text-redactor: styles and own words', async () => {
    const out = await call('text-redactor', { text: 'Asha paid with 4242424242424242. See https://example.com/x.', words: 'asha', style: 'last4', link: true });
    assert.equal(out.text, '█████ paid with •••• 4242. See █████.');
  });
  await test('jwt-inspect: expired and unsigned', async () => {
    const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const out = await call('jwt-inspect', { token: `${part({ alg: 'none' })}.${part({ exp: 100 })}.` });
    assert.equal(out.headline[0], 'Expired');
    assert.match(out.note, /not signed/);
  });
  fs.rmSync(dir, { recursive: true, force: true });
};
