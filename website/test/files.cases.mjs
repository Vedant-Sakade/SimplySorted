import { identify, hexDump, findBytes } from '../src/assets/js/kits/filemagic.js';

export default async ({ test, call, assert }) => {
  const f = (name, content, modified = Date.UTC(2026, 0, 15, 12)) => new File([content], name, { lastModified: modified });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13]);
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];

  await test('file-type-detector: contents beat the name', async () => {
    const out = await call('file-type-detector', { files: [f('photo.jpg', png), f('notes.txt', 'hello'), f('data.json', '{"a":1}'), f('x.docx', 'PK\x03\x04....[Content_Types].xml word/document.xml'), f('empty.bin', '')] });
    assert.deepEqual(out.table.rows.map(r => r[1]), ['PNG picture', 'Plain text', 'JSON data', 'Word document', 'Empty file']);
    assert.match(out.table.rows[0][3], /No: usually .png/);
    assert.equal(out.headline[0], 1);
  });
  await test('file-type-detector: text cut inside a character stays text', async () => assert.equal((await identify(f('a.txt', 'é'.repeat(40000).slice(0, 40000) + 'x'))).kind, 'Plain text'));
  await test('file-inspector: hash and lines', async () => {
    const out = await call('file-inspector', { files: f('a.txt', 'abc') });
    assert.equal(row(out, 'SHA-256'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(row(out, 'Lines'), 1);
  });
  await test('hex-viewer: layout, offset and search', async () => {
    assert.equal(hexDump(new TextEncoder().encode('Hi!')), `00000000  48 69 21${' '.repeat(42)}|Hi!|`);
    const out = await call('hex-viewer', { files: f('a.bin', `${'.'.repeat(40)}needle${'.'.repeat(10)}`), find: 'needle' });
    assert.equal(row(out, 'Found at byte'), '40 (0x28)');
    assert.ok(out.text.startsWith('00000020'));
    const big = new Uint8Array(4 * 1024 * 1024 + 100); big.set([7, 8, 9], 4 * 1024 * 1024 - 1);
    assert.equal(await findBytes(f('b', big), new Uint8Array([7, 8, 9])), 4 * 1024 * 1024 - 1);
  });
  await test('duplicate-files: by contents, not name', async () => {
    const out = await call('duplicate-files', { files: [f('a', 'same'), f('b', 'same'), f('c', 'diff'), f('d', 'longer one'), f('e', ''), f('g', '')] });
    assert.equal(out.headline[0], 1);
    assert.deepEqual(out.table.rows.map(r => r[1]), ['a', 'b']);
    assert.equal(row(out, 'Empty files, not compared'), 2);
  });
  await test('batch-rename: pattern, numbers and clashes', async () => {
    const files = [f('My Holiday.JPG', 'a'), f('my holiday.jpg', 'b')];
    const out = await call('batch-rename', { files, pattern: '{date}-{name}', casing: 'kebab' });
    assert.deepEqual(out.files.map(x => x.name), ['2026-01-15-my-holiday.jpg', '2026-01-15-my-holiday 2.jpg']);
    const numbered = await call('batch-rename', { files, pattern: 'img_{n}', start: 9, pad: 3, extension: 'upper' });
    assert.deepEqual(numbered.files.map(x => x.name), ['img_009.JPG', 'img_010.JPG']);
    const unsafe = await call('batch-rename', { files: [f('a.txt', '')], pattern: '../../{name}' });
    assert.ok(!unsafe.files[0].name.includes('/') && !unsafe.files[0].name.startsWith('.'));
  });
  await test('file-compare: same and different', async () => {
    assert.equal((await call('file-compare', { a: f('a', 'x\ny'), b: f('b', 'x\ny') })).headline[0], 'Identical');
    const out = await call('file-compare', { a: f('a', 'x\ny'), b: f('b', 'x\nz') });
    assert.equal(out.headline[1], 'first difference at byte 2');
    assert.equal(out.text, '  x\n- y\n+ z');
    assert.equal((await call('file-compare', { a: f('a', 'abc'), b: f('b', 'abcd') })).headline[1], 'first difference at byte 3');
  });
  await test('file-size-analyzer: by kind', async () => {
    const out = await call('file-size-analyzer', { files: [f('a.txt', '12345678'), f('b.txt', '12'), f('c', '')] });
    assert.deepEqual(out.table.rows[0], ['.txt', 2, '10 B', '100.0%']);
  });
  await test('folder-inspector: shape', async () => {
    const inside = (p, c) => { const x = f(p.split('/').pop(), c); Object.defineProperty(x, 'webkitRelativePath', { value: p }); return x; };
    const out = await call('folder-inspector', { files: [inside('top/a.txt', '1'), inside('top/sub/.hidden', '')] });
    assert.equal(row(out, 'Folders'), 2);
    assert.equal(row(out, 'Hidden files'), 1);
    assert.equal(row(out, 'Deepest level'), 2);
    assert.deepEqual(Object.keys(out.tree.top), ['a.txt', 'sub']);
  });
};
