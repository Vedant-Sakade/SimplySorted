// PDF tools: build small documents, run the tool, read the result back with PDF.js
// (a different library from the one that wrote it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as L from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { reader, pageText, pagesOf } from '../src/assets/js/kits/pdfcore.js';
import { bookletOrder, writeDate } from '../src/assets/js/kits/pdf-pages.js';
import { unlock, lock, newLock } from '../src/assets/js/kits/pdfcrypt.js';
import { md5 } from '../src/assets/js/kits/md5.js';

const { PDFDocument, StandardFonts, degrees, PDFName, PDFString, PDFHexString } = L;

export default async context => {
  const { test, call, assert } = context;
  await reading(context);
  const asFile = (bytes, name = 'doc.pdf', type = 'application/pdf') => new File([bytes], name, { type });
  async function sample(labels, { size = [400, 600], rotate = [], extra, save } = {}) {
    const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
    for (const [i, label] of labels.entries()) {
      const page = doc.addPage(size);
      page.drawText(label, { x: 40, y: 500, size: 18, font });
      if (rotate[i]) page.setRotation(degrees(rotate[i]));
    }
    await extra?.(doc, font);
    return asFile(await doc.save(save));
  }
  const bytesOf = async out => new Uint8Array(await out.files[0].blob.arrayBuffer());
  const open = async (blob, password) => reader(blob instanceof Uint8Array ? blob : new Uint8Array(await blob.arrayBuffer()), password);
  const texts = async (blob, password) => { const d = await open(blob, password), out = []; for (let i = 1; i <= d.numPages; i++) out.push(await pageText(d, i)); return out; };
  // Where each piece of text lands on the page as a reader sees it, and whether it reads level.
  async function seen(blob, number, wanted) {
    const d = await open(blob), page = await d.getPage(number), view = page.getViewport({ scale: 1 }), items = (await page.getTextContent()).items;
    const item = items.find(i => i.str.includes(wanted));
    assert.ok(item, `“${wanted}” is not on page ${number}: ${items.map(i => i.str).join('|')}`);
    const [a, b, , , x, y] = item.transform, length = Math.hypot(a, b);
    const start = view.convertToViewportPoint(x, y), end = view.convertToViewportPoint(x + a / length * item.width, y + b / length * item.width);
    return { x: start[0], y: start[1], end: end[0], level: Math.abs(end[1] - start[1]) < 1 && end[0] > start[0], w: view.width, h: view.height };
  }
  const near = (a, b, slack = 2) => assert.ok(Math.abs(a - b) <= slack, `${a} is not near ${b}`);
  const MM = 72 / 25.4;

  await test('pdf-watermark-remover: takes out our own stamp and keeps the page', async () => {
    const marked = await call('pdf-watermark', { files: await sample(['Alpha', 'Beta'], { rotate: [90, 0] }), text: 'SECRET' });
    const input = asFile(await bytesOf(marked));
    assert.match((await texts(await bytesOf(marked)))[0], /SECRET/);
    for (const options of [{ slanted: false }, { faint: false }]) {
      const out = await call('pdf-watermark-remover', { files: input, ...options });
      assert.deepEqual((await texts(await bytesOf(out))).map(t => t.trim()), ['Alpha', 'Beta']);
    }
    assert.match((await call('pdf-watermark-remover', { files: input, faint: false, slanted: false })).note, /No watermark/);
    assert.match((await call('pdf-watermark-remover', { files: await sample(['Alpha']) })).note, /No watermark/);
  });
  await test('pdf-watermark-remover: marked watermarks, forms and notes', async () => {
    const tagged = await sample(['Alpha'], { extra: async (doc, font) => {
      const page = doc.getPages()[0];
      page.pushOperators(L.PDFOperator.of('BDC', [PDFName.of('Artifact'), '<< /Subtype /Watermark >>']));
      page.drawText('MARKED', { x: 40, y: 300, size: 30, font });
      page.pushOperators(L.PDFOperator.of('EMC'));
      const stamp = await PDFDocument.create(), other = stamp.addPage([200, 80]);
      other.drawText('WRAPPED', { x: 10, y: 30, size: 20, font: await stamp.embedFont(StandardFonts.Helvetica), opacity: .3 });
      page.drawPage(await doc.embedPage(other), { x: 40, y: 100 });
      page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Watermark', Rect: [0, 0, 10, 10] }))]));
    } });
    const out = await call('pdf-watermark-remover', { files: tagged });
    assert.equal((await texts(await bytesOf(out)))[0].trim(), 'Alpha');
    assert.equal(out.rows[0][1], 3);
  });
  await test('pdf: page lists', () => {
    assert.deepEqual(pagesOf('all', 3), [0, 1, 2]);
    assert.deepEqual(pagesOf('odd', 5), [0, 2, 4]);
    assert.deepEqual(pagesOf('last, 2-3', 6), [1, 2, 5]);
    assert.throws(() => pagesOf('7', 3), /between 1 and 3/);
  });
  await test('pdf-page-numbers: wording, chosen pages and every rotation', async () => {
    const file = await sample(['A', 'B', 'C', 'D'], { rotate: [0, 90, 180, 270] });
    const out = await call('pdf-page-numbers', { files: file, pattern: 'Page {n} of {total}', start: 5, pages: '2-4', at: 'br', margin: 10 });
    const all = await texts(out.files[0].blob);
    assert.ok(!all[0].includes('Page'));
    assert.ok(all[1].includes('Page 5 of 7') && all[3].includes('Page 7 of 7'), all.join(' / '));
    for (const n of [2, 3, 4]) {
      const at = await seen(out.files[0].blob, n, `Page ${n + 3} of 7`);
      assert.ok(at.level, `page ${n} number is not level`);
      near(at.end, at.w - 10 * MM); near(at.y, at.h - 10 * MM);
    }
  });
  await test('pdf-watermark: stamped on every page, level when the angle is zero', async () => {
    const out = await call('pdf-watermark', { files: await sample(['A', 'B'], { rotate: [90, 0] }), angle: 0, scale: 50 });
    for (const n of [1, 2]) { const at = await seen(out.files[0].blob, n, 'CONFIDENTIAL'); assert.ok(at.level); near(at.end - at.x, at.w / 2, 4); near((at.x + at.end) / 2, at.w / 2); }
    const tiled = await call('pdf-watermark', { files: await sample(['A']), at: 'tile' });
    assert.equal((await texts(tiled.files[0].blob))[0].match(/CONFIDENTIAL/g).length, 12);
  });
  await test('pdf-header-footer and date', async () => {
    const out = await call('pdf-header-footer', { files: await sample(['A', 'B']), tc: '{file}', bc: 'Page {n} of {total}' });
    assert.ok((await texts(out.files[0].blob))[1].includes('Page 2 of 2'));
    const top = await seen(out.files[0].blob, 1, 'doc');
    assert.ok(top.y < 60 && Math.abs((top.x + top.end) / 2 - 200) < 2);
    assert.equal(writeDate('2026-12-05', 'long'), '5 December 2026');
    const dated = await call('pdf-add-date', { files: await sample(['A']), day: '2026-12-05', format: 'us' });
    assert.ok((await texts(dated.files[0].blob))[0].includes('Dated 12/05/2026'));
  });
  await test('pdf-bates: one run across documents', async () => {
    const out = await call('pdf-bates', { files: [await sample(['A', 'B']), await sample(['C'])], prefix: 'X-', digits: 4, start: 9 });
    assert.deepEqual(out.table.rows.map(r => r.slice(1)), [['X-0009', 'X-0010'], ['X-0011', 'X-0011']]);
    assert.ok((await texts(out.files[1].blob))[0].includes('X-0011'));
    assert.notEqual(out.files[0].name, out.files[1].name);
  });
  await test('pdf-extract-odd-even and interleave', async () => {
    const out = await call('pdf-extract-odd-even', { files: await sample(['p1', 'p2', 'p3', 'p4', 'p5']) });
    assert.deepEqual(await texts(out.files[0].blob), ['p1', 'p3', 'p5']);
    assert.deepEqual(await texts(out.files[1].blob), ['p2', 'p4']);
    const woven = await call('pdf-interleave', { a: await sample(['A1', 'A3', 'A5']), b: await sample(['B6', 'B4', 'B2']) });
    assert.deepEqual(await texts(woven.files[0].blob), ['A1', 'B2', 'A3', 'B4', 'A5', 'B6']);
  });
  await test('pdf-n-up: reading order on the sheet, turned pages upright', async () => {
    const out = await call('pdf-n-up', { files: await sample(['p1', 'p2', 'p3', 'p4', 'p5'], { rotate: [0, 90, 180, 270, 0] }) });
    const all = await texts(out.files[0].blob);
    assert.equal(all.length, 2);
    const spots = [];
    for (const label of ['p1', 'p2', 'p3', 'p4']) spots.push(await seen(out.files[0].blob, 1, label));
    assert.ok(spots[0].x < 297 && spots[0].y < 421, 'first is top left');
    assert.ok(spots[1].x > 297 && spots[1].y < 421, 'second is top right');
    assert.ok(spots[2].y > 421 && spots[2].x > 100, 'third is bottom left, upside down');
    assert.equal(spots[0].level, true);
    assert.equal(spots[1].level, false, 'a page turned a quarter reads sideways, as it did before');
    assert.ok(all[1].includes('p5'));
  });
  await test('pdf-booklet: fold order and blanks', async () => {
    assert.deepEqual(bookletOrder(8), [[8, 1], [2, 7], [6, 3], [4, 5]]);
    const out = await call('pdf-booklet', { files: await sample(['p1', 'p2', 'p3', 'p4', 'p5']) });
    assert.equal(out.rows.find(r => r[0] === 'Blank pages added')[1], 3);
    assert.deepEqual((await texts(out.files[0].blob)).map(t => t.replace(/\s+/g, '')), ['p1', 'p2', 'p3', 'p4p5']);
    assert.ok((await seen(out.files[0].blob, 1, 'p1')).x > 421, 'the cover sits on the right half');
  });
  const viewOf = async (blob, n = 1) => { const v = (await (await open(blob)).getPage(n)).getViewport({ scale: 1 }); return [v.width, v.height]; };
  await test('pdf-crop and margins follow the page as it is seen', async () => {
    const turned = await sample(['A'], { rotate: [90] });
    const cut = await call('pdf-crop', { files: turned, top: 20, right: 0, bottom: 0, left: 0 });
    let [w, h] = await viewOf(cut.files[0].blob); near(w, 600, .1); near(h, 400 - 20 * MM, .1);
    const grown = await call('pdf-margins', { files: turned, top: 0, right: 0, bottom: 0, left: 10 });
    [w, h] = await viewOf(grown.files[0].blob); near(w, 600 + 10 * MM, .1); near(h, 400, .1);
    const kept = await call('pdf-margins', { files: turned, mode: 'keep', top: 20, right: 20, bottom: 20, left: 20 });
    [w, h] = await viewOf(kept.files[0].blob); near(w, 600, .1); near(h, 400, .1);
    const at = await seen(kept.files[0].blob, 1, 'A');
    assert.ok(at.x > 20 * MM && at.y > 20 * MM && !at.level);
  });
  await test('pdf-resize: new paper, turned to match', async () => {
    const out = await call('pdf-resize', { files: await sample(['A', 'B'], { rotate: [0, 90] }) });
    let [w, h] = await viewOf(out.files[0].blob, 1); near(w, 595.28, .1); near(h, 841.89, .1);
    [w, h] = await viewOf(out.files[0].blob, 2); near(w, 841.89, .1); near(h, 595.28, .1);
    assert.ok((await seen(out.files[0].blob, 2, 'B')).level === false);
  });
  await test('pdf-flatten: field and comment text become part of the page', async () => {
    const file = await sample(['A'], { extra: async (doc, font) => {
      const page = doc.getPage(0), field = doc.getForm().createTextField('name');
      field.setText('Filled in here'); field.addToPage(page, { x: 40, y: 300, width: 200, height: 24 });
      const stream = doc.context.stream('BT /F1 14 Tf 2 4 Td (Margin note) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 120, 20], Resources: { Font: { F1: font.ref } } });
      const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [200, 100, 320, 120], AP: { N: doc.context.register(stream) } }));
      page.node.addAnnot(note);
    } });
    const out = await call('pdf-flatten', { files: file });
    const d = await open(out.files[0].blob);
    assert.equal((await (await d.getPage(1)).getAnnotations()).length, 0);
    const text = (await texts(out.files[0].blob))[0];
    assert.ok(text.includes('Filled in here') && text.includes('Margin note'), text);
    const at = await seen(out.files[0].blob, 1, 'Margin note');
    near(at.x, 202, 1); near(at.y, 600 - 104, 1);
  });
  await test('pdf-remove-metadata: nothing left to find', async () => {
    const file = await sample(['A'], { extra: doc => {
      doc.setAuthor('Hidden Author'); doc.setTitle('Hidden Title'); doc.setProducer('Secret Producer');
      const xmp = doc.context.stream('<x:xmpmeta><dc:creator>Hidden Author</dc:creator></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
      doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmp));
    }, save: { useObjectStreams: false } });
    const bytes = await bytesOf(await call('pdf-remove-metadata', { files: file }));
    const d = await open(bytes), meta = await d.getMetadata();
    for (const key of ['Author', 'Title', 'Producer', 'ModDate', 'CreationDate', 'Creator']) assert.equal(meta.info[key], undefined, key);
    assert.equal(meta.metadata, null);
    const again = await PDFDocument.load(bytes, { updateMetadata: false });
    const dump = again.context.enumerateIndirectObjects().map(([, o]) => o.contents ? Buffer.from(o.contents).toString('latin1') + o.dict.toString() : o.toString()).join('');
    const utf16 = s => Buffer.from(s, 'utf16le').swap16().toString('hex').toUpperCase();
    for (const secret of ['Hidden', 'Secret Producer', utf16('Hidden'), utf16('Secret')]) assert.ok(!dump.includes(secret), secret);
  });

  /* locks */
  const locked = await sample(['Secret one', 'Secret two'], { extra: d => d.setAuthor('Hidden Author') });
  await test('pdf-protect, change password and unlock', async () => {
    const protect = await call('pdf-protect', { files: locked, password: 'first pass ü', again: 'first pass ü' });
    const sealed = await bytesOf(protect);
    await assert.rejects(open(sealed), /needs a password/);
    await assert.rejects(open(sealed, 'nope'), /not right/);
    assert.deepEqual(await texts(sealed, 'first pass ü'), ['Secret one', 'Secret two']);
    assert.ok(!Buffer.from(sealed).includes('Secret'));
    await assert.rejects(call('pdf-protect', { files: asFile(sealed), password: 'x', again: 'x' }), /already has a lock/);
    await assert.rejects(call('pdf-protect', { files: locked, password: 'a', again: 'b' }), /do not match/);
    await assert.rejects(call('pdf-watermark', { files: asFile(sealed) }), /Unlock PDF/);
    await assert.rejects(call('pdf-change-password', { files: asFile(sealed), old: 'bad', password: 'n', again: 'n' }), /needs its password|not right/);
    const changed = await bytesOf(await call('pdf-change-password', { files: asFile(sealed), old: 'first pass ü', password: 'second', again: 'second' }));
    assert.deepEqual(await texts(changed, 'second'), ['Secret one', 'Secret two']);
    await assert.rejects(open(changed, 'first pass ü'), /not right/);
    await assert.rejects(call('pdf-unlock', { files: asFile(changed), password: '' }), /needs its password/);
    const free = await bytesOf(await call('pdf-unlock', { files: asFile(changed), password: 'second' }));
    assert.deepEqual(await texts(free), ['Secret one', 'Secret two']);
    assert.equal((await (await open(free)).getMetadata()).info.Author, 'Hidden Author');
    await assert.rejects(call('pdf-unlock', { files: asFile(free), password: '' }), /nothing to remove/);
  });
  await test('pdf-restrict: opens freely, carries the limits, lifts them with its password', async () => {
    const out = await bytesOf(await call('pdf-restrict', { files: locked, print: true, password: 'chief' }));
    assert.deepEqual(await texts(out), ['Secret one', 'Secret two']);
    const flags = await (await open(out)).getPermissions();
    assert.ok(flags.includes(4) && !flags.includes(16) && !flags.includes(8), String(flags));
    await assert.rejects(call('pdf-change-password', { files: asFile(out), old: 'wrong', password: 'n', again: 'n' }), /not right/);
    const lifted = await unlock(out, 'chief');
    assert.equal(lifted.role, 'owner');
    assert.deepEqual(await texts(lifted.bytes), ['Secret one', 'Secret two']);
  });
  await test('unlock: AES-256 with packed object groups', async () => {
    const plain = new Uint8Array(await (await sample(['Packed one', 'Packed two'], { extra: d => d.setAuthor('Hidden Author') })).arrayBuffer());
    const doc = await PDFDocument.load(plain, { updateMetadata: false });
    await doc.flush();
    const { context } = doc, { fileKey, entry } = await newLock(L, context, { user: 'pk', owner: 'pk', permissions: -4 });
    context.trailerInfo.Encrypt = entry;
    const seal = data => { const iv = crypto.randomBytes(16), c = crypto.createCipheriv('aes-256-cbc', fileKey, iv); return new Uint8Array(Buffer.concat([iv, c.update(data), c.final()])); };
    const proto = L.PDFObjectStream.prototype, real = proto.getContents, done = new WeakMap();
    proto.getContents = function () { if (!done.has(this)) done.set(this, seal(real.call(this))); return done.get(this); };
    for (const [ref, o] of context.enumerateIndirectObjects()) if (o instanceof L.PDFRawStream) context.assign(ref, L.PDFRawStream.of(o.dict, seal(o.contents)));
    proto.getContentsSize = function () { return this.getContents().length; };
    let sealed;
    try { sealed = await L.PDFStreamWriter.forContext(context, Infinity).serializeToBuffer(); } finally { proto.getContents = real; delete proto.getContentsSize; }
    assert.ok(Buffer.from(sealed).includes('/ObjStm'));
    assert.deepEqual(await texts(sealed, 'pk'), ['Packed one', 'Packed two'], 'PDF.js opens the test file');
    const back = await unlock(sealed, 'pk');
    assert.deepEqual(await texts(back.bytes), ['Packed one', 'Packed two']);
    assert.equal((await (await open(back.bytes)).getMetadata()).info.Author, 'Hidden Author');
  });
  // The older locks, written here by hand and confirmed with PDF.js before unlocking.
  for (const [label, V, R, n, aes] of [['RC4 40-bit', 1, 2, 5, false], ['AES 128-bit', 4, 4, 16, true]]) await test(`unlock: ${label}`, async () => {
    const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
    const { rc4 } = await import('../src/assets/js/kits/pdfcrypt.js');
    const doc = await PDFDocument.load(new Uint8Array(await locked.arrayBuffer()), { updateMetadata: false });
    const plain = await doc.save({ useObjectStreams: false });
    const { context } = await PDFDocument.load(plain, { updateMetadata: false });
    const join = (...p) => new Uint8Array(Buffer.concat(p.map(x => Buffer.from(x))));
    const pad = s => join(Buffer.from(s), PAD).slice(0, 32), id = crypto.randomBytes(16), P = -4;
    let h = md5(pad('boss')); if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h);
    let O = rc4(h.slice(0, n), pad('user')); if (R >= 3) for (let i = 1; i < 20; i++) O = rc4(h.slice(0, n).map(b => b ^ i), O);
    const pBytes = Buffer.alloc(4); pBytes.writeInt32LE(P);
    let key = md5(join(pad('user'), O, pBytes, id)); if (R >= 3) for (let i = 0; i < 50; i++) key = md5(key.slice(0, n)); key = key.slice(0, n);
    let U = R === 2 ? rc4(key, PAD) : rc4(key, md5(join(PAD, id)));
    if (R >= 3) { for (let i = 1; i < 20; i++) U = rc4(key.map(b => b ^ i), U); U = join(U, new Uint8Array(16)); }
    const seal = ref => data => {
      const own = md5(join(key, [ref.objectNumber & 255, ref.objectNumber >> 8 & 255, 0, 0, 0], aes ? 'sAlT' : [])).slice(0, Math.min(n + 5, 16));
      if (!aes) return rc4(own, data);
      const iv = crypto.randomBytes(16), c = crypto.createCipheriv('aes-128-cbc', own, iv); return join(iv, c.update(data), c.final());
    };
    const walk = (o, f) => {
      if (o instanceof PDFString || o instanceof PDFHexString) return PDFHexString.of(Buffer.from(f(o.asBytes())).toString('hex'));
      if (o instanceof L.PDFArray) for (let i = 0; i < o.size(); i++) o.set(i, walk(o.get(i), f));
      else if (o instanceof L.PDFDict) for (const [k, v] of o.entries()) o.set(k, walk(v, f));
      else if (o instanceof L.PDFRawStream) { walk(o.dict, f); return L.PDFRawStream.of(o.dict, f(o.contents)); }
      return o;
    };
    for (const [ref, o] of context.enumerateIndirectObjects()) context.assign(ref, walk(o, seal(ref)));
    const hex = b => PDFHexString.of(Buffer.from(b).toString('hex'));
    context.trailerInfo.Encrypt = context.register(context.obj({ Filter: 'Standard', V, R, Length: n * 8, P, O: hex(O), U: hex(U), ...(aes ? { CF: { StdCF: { CFM: 'AESV2', Length: 16 } }, StmF: 'StdCF', StrF: 'StdCF' } : {}) }));
    context.trailerInfo.ID = context.obj([hex(id), hex(id)]);
    const sealed = await L.PDFWriter.forContext(context, Infinity).serializeToBuffer();
    assert.deepEqual(await texts(sealed, 'user'), ['Secret one', 'Secret two'], 'PDF.js opens the test file');
    for (const pw of ['user', 'boss']) {
      const back = await unlock(sealed, pw);
      assert.deepEqual(await texts(back.bytes), ['Secret one', 'Secret two']);
      assert.equal((await (await open(back.bytes)).getMetadata()).info.Author, 'Hidden Author');
    }
    await assert.rejects(unlock(sealed, 'nope'), /not right/);
  });

  /* making */
  await test('text-to-pdf: every word survives wrapping and page breaks', async () => {
    const words = Array.from({ length: 1500 }, (_, i) => `w${i}`).join(' ');
    const out = await call('text-to-pdf', { text: `${words}\n\n    indented café “quoted”\nlong${'x'.repeat(300)}end`, numbers: true });
    const all = await texts(out.files[0].blob);
    assert.ok(all.length > 1);
    const joined = all.map(t => t.replace(/\n\d+ \/ \d+$/, '')).join('\n');
    assert.deepEqual(joined.match(/\bw\d+\b/g), words.split(' '));
    assert.ok(joined.includes('café “quoted”'));
    assert.equal(joined.replace(/\s/g, '').match(/longx+end/)[0].length, 307);
    assert.ok(all.at(-1).includes(`${all.length} / ${all.length}`));
    assert.ok((await seen(out.files[0].blob, all.length, 'indented')).x > 20 * MM + 8, 'leading spaces are kept');
  });
  await test('text-to-pdf: other alphabets need a font, and work with one', async () => {
    await assert.rejects(call('text-to-pdf', { text: 'price ₹5 日本' }), /no ₹ 日 本.*Add a font file/);
    const font = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf';
    if (!fs.existsSync(font)) return;
    const own = asFile(fs.readFileSync(font), 'u.ttf', 'font/ttf');
    await assert.rejects(call('text-to-pdf', { text: 'price ₹5', font: own }), /Your font has no ₹/);
    const out = await call('text-to-pdf', { text: 'café Ω 日本', font: own });
    assert.ok((await texts(out.files[0].blob))[0].includes('café Ω 日本'));
    assert.ok(out.files[0].blob.size < 100000, 'only the used letters are packed in');
  });
  await test('markdown-to-pdf: structure and links', async () => {
    const out = await call('markdown-to-pdf', { text: '# Big title\n\nSome **bold** & <span>plain</span> `a &amp; b`.\n\n1. first\n2. second\n   - inner\n\n| H1 | H2 |\n|----|----|\n| c1 | c2 |\n\n```\ncode  line\n```\n\n[site](https://example.com/a(b))', numbers: false });
    const text = (await texts(out.files[0].blob))[0];
    for (const bit of ['Big title', 'Some bold & plain a &amp; b.', '1. first', '2. second', '– inner', 'H1', 'c2', 'code', 'site']) assert.ok(text.replace(/ +/g, ' ').includes(bit) || text.includes(bit), `${bit} in ${text}`);
    const notes = await (await (await open(out.files[0].blob)).getPage(1)).getAnnotations();
    assert.equal(notes[0].url, 'https://example.com/a%28b%29');
  });
  await test('html-to-pdf: words in, scripts and styles out', async () => {
    const out = await call('html-to-pdf', { text: '<html><head><title>no</title><style>p{color:red}</style></head><body><h2>Head &amp; tail</h2><script>alert(1)</script><ul><li>one<ul><li>two</li></ul></li></ul><table><tr><th>k</th></tr><tr><td><p>v</p></td></tr></table><pre>  spaced\n&lt;tag&gt;</pre></body></html>', numbers: false });
    const text = (await texts(out.files[0].blob))[0];
    assert.ok(!/alert|color|\bno\b/.test(text), text);
    for (const bit of ['Head & tail', 'one', 'two', 'k', 'v', 'spaced', '<tag>']) assert.ok(text.includes(bit), bit);
    assert.ok((await seen(out.files[0].blob, 1, 'two')).x > (await seen(out.files[0].blob, 1, 'one')).x + 10, 'inner list is indented');
  });
  await test('docx-to-pdf: a Word file written by macOS', async () => {
    if (!fs.existsSync('/usr/bin/textutil')) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-docx-'));
    fs.writeFileSync(path.join(dir, 'in.html'), '<h1>Report heading</h1><p>Hello <b>bold</b> <i>world</i> again.</p><ol><li>alpha</li><li>beta</li></ol><table border="1"><tr><td>left cell</td><td>right cell</td></tr></table>');
    execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', path.join(dir, 'out.docx'), path.join(dir, 'in.html')]);
    const out = await call('docx-to-pdf', { file: asFile(fs.readFileSync(path.join(dir, 'out.docx')), 'out.docx') });
    const text = (await texts(out.files[0].blob)).join('\n').replace(/ +/g, ' ');
    for (const bit of ['Report heading', 'Hello bold world again.', 'alpha', 'beta', 'left cell', 'right cell']) assert.ok(text.includes(bit), `${bit} in ${text}`);
    assert.equal(out.files[0].name, 'out.pdf');
  });
  await test('docx-to-pdf: numbering, spaces, page break and picture', async () => {
    const W = 'xmlns:w="w" xmlns:r="r" xmlns:a="a" xmlns:wp="wp"';
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
    const p = (inner, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`, r = t => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;
    const list = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
    const zip = zipSync({
      'word/document.xml': strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${p(r('Two') + r(' ') + r('words &amp; more'))}${p(r('x'), list)}${p(r('y'), list)}${p('<w:r><w:br w:type="page"/></w:r>')}${p('<w:r><w:drawing><wp:inline><wp:extent cx="127000" cy="127000"/><a:blip r:embed="rId9"/></wp:inline></w:drawing></w:r>')}${p(r('last page'))}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`),
      'word/numbering.xml': strToU8(`<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`),
      'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="rId9" Type="image" Target="media/i.png"/></Relationships>'),
      'word/media/i.png': new Uint8Array(png),
    });
    const out = await call('docx-to-pdf', { file: asFile(zip, 'n.docx') });
    const all = await texts(out.files[0].blob);
    assert.deepEqual(all.map(t => t.replace(/ +/g, ' ')), ['Two words & more\n1. x\n2. y', 'last page']);
    const d = await open(out.files[0].blob), page = await d.getPage(2), ops = await page.getOperatorList(), { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    assert.ok(ops.fnArray.includes(OPS.paintImageXObject));
    near(page.getViewport({ scale: 1 }).width, 612, .1);
  });
  await test('pptx-to-pdf: a page for each slide, in order', async () => {
    const N = 'xmlns:p="p" xmlns:a="a" xmlns:r="r"';
    const slide = (title, body) => strToU8(`<p:sld ${N}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${body}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
    const zip = zipSync({
      'ppt/presentation.xml': strToU8(`<p:presentation ${N}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>'),
      'ppt/slides/slide1.xml': slide('Closing', 'bye'),
      'ppt/slides/slide2.xml': slide('Opening', 'hello'),
    });
    const out = await call('pptx-to-pdf', { file: asFile(zip, 's.pptx') });
    assert.deepEqual((await texts(out.files[0].blob)).map(t => t.replace(/\s+/g, ' ')), ['Opening • hello', 'Closing • bye']);
    const [w, h] = await viewOf(out.files[0].blob); near(w, 960, .1); near(h, 540, .1);
  });
};

const reading = async ({ test, call, assert }) => {
  const { paperName, linesToHtml, lineChanges } = await import('../src/assets/js/kits/pdf-read.js');
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];
  const asFile = (bytes, name = 'doc.pdf') => new File([bytes], name, { type: 'application/pdf' });
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.TimesRoman);
  const first = doc.addPage([595.28, 841.89]), second = doc.addPage([792, 612]);
  first.drawText('Annual report', { x: 50, y: 780, size: 30, font });
  first.drawText('The first line of a paragraph that', { x: 50, y: 730, size: 11, font });
  first.drawText('carries on <here> & ends.', { x: 50, y: 716, size: 11, font, color: L.cmyk(0, 1, 1, 0) });
  second.drawText('Second page words, four five.', { x: 50, y: 500, size: 11, font, color: L.rgb(1, 0, 0) });
  const image = await doc.embedPng(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64'));
  second.drawImage(image, { x: 10, y: 10, width: 20, height: 20 });
  await doc.attach(Buffer.from('hello attachment'), '../../note.txt', { mimeType: 'text/plain' });
  doc.setTitle('Report'); doc.setAuthor('A. Writer');
  const bytes = await doc.save(), file = () => asFile(bytes, 'report.pdf');

  await test('pdf-inspector', async () => {
    const out = await call('pdf-inspector', { files: file() });
    assert.equal(row(out, 'Pages'), 2); assert.equal(row(out, 'Title'), 'Report'); assert.equal(row(out, 'Author'), 'A. Writer');
    assert.equal(row(out, 'Page size'), 'A4 portrait, Letter landscape'); assert.equal(row(out, 'Attached files'), 1); assert.equal(row(out, 'Lock'), 'None');
    const sealed = await lock(bytes, { user: 'q' });
    assert.equal((await call('pdf-inspector', { files: asFile(sealed) })).headline[0], 'Locked');
  });
  await test('pdf-page-counter, dimensions, words', async () => {
    const counted = await call('pdf-page-counter', { files: [file(), asFile(await lock(bytes, { user: 'q' }), 'l.pdf'), asFile('nonsense', 'x.pdf')] });
    assert.deepEqual(counted.table.rows.map(r => r[1]), [2, 'Locked', 'Not readable']);
    assert.equal(counted.headline[0], 2);
    assert.equal(paperName(297, 210), 'A4'); assert.equal(paperName(100, 100), 'Custom');
    const sizes = await call('pdf-page-dimensions', { files: file() });
    assert.deepEqual(sizes.table.rows[0].slice(0, 6), [1, '210.0', '297.0', '595 × 842', 'A4', 'Portrait']);
    const words = await call('pdf-word-counter', { files: file() });
    assert.equal(words.headline[0], 18); assert.deepEqual(words.table.rows.map(r => r[1]), [13, 5]);
  });
  await test('pdf-version, fonts, colours, attachments', async () => {
    assert.equal((await call('pdf-version', { files: file() })).headline[0], 'PDF 1.7');
    const fonts = await call('pdf-fonts', { files: file() });
    assert.deepEqual(fonts.table.rows, [['Times-Roman', 'Type1', 'No', 'No', '1-2']]);
    const colours = await call('pdf-color-space', { files: file() });
    assert.equal(row(colours, 'Uses CMYK'), 'Yes');
    const spaces = Object.fromEntries(colours.table.rows.map(r => [r[0], r.slice(1)]));
    assert.equal(spaces.DeviceRGB[0], 1); assert.ok(spaces.DeviceRGB[1] >= 1 && spaces.DeviceCMYK[1] === 1, JSON.stringify(spaces));
    const files = await call('pdf-attachments', { files: file() });
    assert.equal(files.files[0].name, 'note.txt'); assert.equal(await files.files[0].blob.text(), 'hello attachment');
  });
  await test('pdf-structure and size', async () => {
    const parts = await call('pdf-structure', { files: file() });
    const kinds = Object.fromEntries(parts.table.rows);
    assert.equal(kinds.Page, 2); assert.equal(kinds.Catalog, 1); assert.ok(row(parts, 'Packed object groups') >= 1);
    const weight = await call('pdf-size-analyzer', { files: file() });
    const share = weight.table.rows.reduce((n, r) => n + parseFloat(r[2]), 0);
    assert.ok(Math.abs(share - 100) < 1, String(share));
    for (const label of ['Pictures', 'Page drawing instructions', 'Attached files']) assert.ok(weight.table.rows.some(r => r[0] === label), label);
  });
  await test('pdf-to-html and line changes', async () => {
    const out = await call('pdf-to-html', { files: file(), pages: '1' });
    assert.ok(out.html.includes('<h1>Annual report</h1>'), out.html);
    assert.ok(out.html.includes('<p>The first line of a paragraph that carries on &lt;here&gt; &amp; ends.</p>'), out.html);
    assert.deepEqual(lineChanges(['a', 'b', 'c'], ['a', 'x', 'c', 'd']), ['- b', '+ x', '+ d']);
  });
};
