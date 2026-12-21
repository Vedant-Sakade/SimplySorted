import * as P from '../src/assets/js/kits/pixels.js';
import { cropBox, sizeFor } from '../src/assets/js/kits/image-batch.js';
import { coverZoom } from '../src/assets/js/kits/imagekit.js';
import { framed } from '../src/assets/js/kits/social.js';
import { spot, slant } from '../src/assets/js/kits/image-compose.js';

export default async ({ test, call, assert }) => {
  const img = (width, ...pixels) => ({ width, height: pixels.length / width, data: new Uint8ClampedArray(pixels.flat()) });
  const px = (i, n) => [...i.data.slice(n * 4, n * 4 + 4)];
  const red = [255, 0, 0, 255], white = [255, 255, 255, 255], black = [0, 0, 0, 255], green = [0, 255, 0, 255];
  const flat = (w, h, c) => img(w, ...Array.from({ length: w * h }, () => c));

  await test('image pixels: grey, invert, posterize, threshold', () => {
    assert.deepEqual(px(P.grayscale(img(1, red)), 0), [54, 54, 54, 255]);
    assert.deepEqual(px(P.invert(img(1, red)), 0), [0, 255, 255, 255]);
    assert.deepEqual(px(P.posterize(img(1, [100, 200, 30, 255]), 2), 0), [0, 255, 0, 255]);
    assert.deepEqual(px(P.threshold(img(2, [10, 10, 10, 255], [240, 240, 240, 255]), 128), 1), white);
    const level = P.otsu(img(4, black, black, white, white));
    assert.ok(level > 0 && level < 255);
  });
  await test('image pixels: turning hue and no change', () => {
    assert.deepEqual(px(P.hueSat(img(1, [90, 120, 200, 255]), 0, 0, 0), 0), [90, 120, 200, 255]);
    const grey = px(P.hueSat(img(1, [90, 90, 90, 255]), 120, 50, 0), 0);
    assert.ok(grey.slice(0, 3).every(v => Math.abs(v - 90) <= 1), String(grey));
    assert.deepEqual(px(P.adjust(img(1, [90, 120, 200, 255])), 0), [90, 120, 200, 255]);
  });
  await test('image pixels: shadows, highlights, vibrance and tint', () => {
    const tone = (c, how) => px(P.adjust(img(1, c), how), 0);
    const dark = [40, 40, 40, 255], light = [220, 220, 220, 255];
    assert.ok(tone(dark, { shadows: 80 })[0] - 40 > tone(light, { shadows: 80 })[0] - 220);
    assert.ok(220 - tone(light, { highlights: -80 })[0] > 40 - tone(dark, { highlights: -80 })[0]);
    assert.ok(tone([150, 120, 120, 255], { vibrance: 100 })[0] - 150 > 0);
    assert.ok(tone([100, 100, 100, 255], { tint: 60 })[1] < 100);
  });
  await test('image geometry: straighten zoom, gradient angle and photo position', () => {
    const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
    assert.equal(coverZoom(400, 200, 0), 1);
    assert.ok(Math.abs(coverZoom(100, 100, 45) - Math.SQRT2) < 1e-9);
    assert.ok(close(slant(400, 200, 0), [0, 0, 400, 200]));
    assert.ok(close(framed(400, 200, [100, 0, 200, 200], {}), [100, 0, 200, 200]));
    assert.ok(close(framed(400, 200, [100, 0, 200, 200], { across: 100 }), [0, 0, 200, 200]));
  });
  await test('image pixels: blur keeps flat colour and ignores clear pixels', () => {
    assert.deepEqual(px(P.blur(flat(6, 6, [40, 80, 120, 255]), 3), 14), [40, 80, 120, 255]);
    const edge = P.blur(img(4, red, red, [0, 0, 0, 0], [0, 0, 0, 0]), 1);
    assert.equal(edge.data[4], 255);
  });
  await test('image pixels: pixelate averages blocks', () => assert.deepEqual(px(P.pixelate(img(2, black, white, black, white), 2), 0), [128, 128, 128, 255]));
  await test('image pixels: background removed only from the edges', () => {
    const w = white, r = red;
    const ring = img(5, w, w, w, w, w, w, r, r, r, w, w, r, w, r, w, w, r, r, r, w, w, w, w, w, w);
    const out = P.keyOut(P.copy(ring), { r: 255, g: 255, b: 255 }, { tolerance: 10, soft: 0 });
    assert.equal(px(out, 0)[3], 0);
    assert.equal(px(out, 12)[3], 255);
    assert.equal(px(out, 6)[3], 255);
    assert.equal(px(P.keyOut(P.copy(ring), { r: 255, g: 255, b: 255 }, { tolerance: 10, soft: 0, connected: false }), 12)[3], 0);
    assert.deepEqual(P.bounds(out), { x: 1, y: 1, w: 3, h: 3 });
    assert.deepEqual(P.cornerColour(ring), { r: 255, g: 255, b: 255 });
  });
  await test('image pixels: green screen', () => {
    const out = P.greenScreen(img(2, green, [200, 150, 120, 255]), {});
    assert.equal(px(out, 0)[3], 0);
    assert.deepEqual(px(out, 1), [200, 150, 120, 255]);
  });
  await test('image pixels: main colours', () => {
    const list = P.dominant(img(4, red, red, red, white), 4);
    assert.equal(list.length, 2);
    assert.deepEqual([list[0].r, list[0].g, list[0].share], [255, 0, .75]);
  });
  await test('image pixels: compare and ascii', () => {
    assert.equal(P.compare(img(2, red, white), img(2, red, black)).changed, 1);
    assert.equal(P.compare(flat(2, 2, red), flat(3, 2, red)).changed, 2);
    assert.equal(P.ascii(img(2, black, white), P.RAMPS.simple), '# ');
  });
  await test('image pixels: icon file layout', () => {
    const out = P.ico([{ size: 16, bytes: new Uint8Array([1, 2, 3]) }, { size: 256, bytes: new Uint8Array([4]) }]);
    const v = new DataView(out.buffer);
    assert.deepEqual([v.getUint16(2, true), v.getUint16(4, true), out[6], out[22], v.getUint32(14, true), v.getUint32(18, true), v.getUint32(34, true)], [1, 2, 16, 0, 3, 38, 41]);
  });
  await test('batch-crop: shapes', () => {
    assert.deepEqual(cropBox(1600, 900, '1:1'), { x: 350, y: 0, w: 900, h: 900 });
    assert.deepEqual(cropBox(900, 1600, '16:9', 'bottom'), { x: 0, y: 1094, w: 900, h: 506 });
  });
  await test('batch-resize: sizes', () => {
    assert.deepEqual(sizeFor(4000, 3000, 'side', 1600, false), [1600, 1200]);
    assert.deepEqual(sizeFor(400, 300, 'width', 1600, false), [400, 300]);
    assert.deepEqual(sizeFor(400, 300, 'percent', 200, false), [800, 600]);
  });
  await test('image-watermark: corners', () => assert.deepEqual(spot('br', 100, 100, 20, 10, 5), [75, 85]));
  await test('image-to-base64: there and back', async () => {
    const out = await call('image-to-base64', { files: new File(['hello'], 'a.txt', { type: 'text/plain' }), as: 'raw' });
    assert.equal(out.text, 'aGVsbG8=');
    const back = await call('image-to-base64', { text: 'data:text/plain;base64,aGVsbG8=' });
    assert.equal(await back.files[0].blob.text(), 'hello');
    assert.equal((await call('image-to-base64')).media.name, 'decoded.svg');
  });
};
