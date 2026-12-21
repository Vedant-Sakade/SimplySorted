import * as P from '../src/assets/js/kits/pixels.js';
import { inpaint, pickMark } from '../src/assets/js/kits/inpaint.js';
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
  await test('image repair: a painted block is rebuilt from the pattern around it', async () => {
    const stripes = () => img(96, ...Array.from({ length: 96 * 64 }, (_, i) => i % 96 % 16 < 8 ? white : black));
    const picture = stripes(), mask = new Uint8Array(96 * 64);
    for (let y = 24; y < 40; y++) for (let x = 36; x < 60; x++) { mask[y * 96 + x] = 1; picture.data.set(red, (y * 96 + x) * 4); }
    assert.equal(await inpaint(picture, mask), true);
    assert.deepEqual([...picture.data], [...stripes().data]);
    assert.equal(await inpaint(picture, new Uint8Array(96 * 64)), false);
    await assert.rejects(inpaint(picture, new Uint8Array(96 * 64).fill(1)), /Too much/);
  });
  await test('image repair: a rough scribble is narrowed to the lettering under it', async () => {
    const W = 200, H = 120, ground = (x, y) => [40 + x % 7 * 6, 90 + y % 5 * 8, 60 + (x + y) % 9 * 5, 255];
    const picture = img(W, ...Array.from({ length: W * H }, (_, i) => ground(i % W, i / W | 0)));
    const mask = new Uint8Array(W * H), letter = (x, y) => y >= 50 && y < 70 && x >= 60 && x < 140 && x % 20 < 8;
    for (let y = 40; y < 80; y++) for (let x = 40; x < 160; x++) { mask[y * W + x] = 1; if (letter(x, y)) picture.data.set(white, (y * W + x) * 4); }
    const tight = pickMark(picture, mask);
    assert.ok(tight, 'the white lettering was not found');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (letter(x, y)) assert.equal(tight[y * W + x], 1);
    assert.ok(tight.reduce((a, b) => a + b, 0) < mask.reduce((a, b) => a + b, 0) * .75, 'nearly everything painted would be rebuilt');
    assert.equal(pickMark(flat(W, H, green), mask), null);
  });
  await test('image repair: a big mark on a big picture leaves nothing of it behind', async () => {
    const W = 700, H = 600, plain = () => ({ width: W, height: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => green[i % 4]) }), picture = plain(), mask = new Uint8Array(W * H);
    for (let y = 80; y < 520; y++) for (let x = 100; x < 600; x++) { mask[y * W + x] = 1; picture.data.set(red, (y * W + x) * 4); }
    await inpaint(picture, mask);
    assert.deepEqual(picture.data, plain().data);
  });
  await test('image repair: shading that runs across a hole meets without a hard line', async () => {
    const W = 120, H = 120, picture = img(W, ...Array.from({ length: W * H }, (_, i) => { const v = 40 + (i / W | 0); return [v, v, v, 255]; }));
    const mask = new Uint8Array(W * H);
    for (let y = 40; y < 80; y++) for (let x = 20; x < 100; x++) { mask[y * W + x] = 1; picture.data.set(red, (y * W + x) * 4); }
    await inpaint(picture, mask);
    let step = 0;
    for (let y = 39; y < 80; y++) for (let x = 20; x < 100; x++) step = Math.max(step, Math.abs(picture.data[((y + 1) * W + x) * 4] - picture.data[(y * W + x) * 4]));
    assert.ok(step <= 4, `brightness jumps by ${step} from one row to the next`);
  });
  await test('image repair: on a gradient, the lettering is picked and not a shade of the backdrop', async () => {
    const W = 600, H = 400, shade = y => 200 - Math.round(y * .3), letter = (x, y) => y >= 180 && y <= 222 && x >= 200 && x < 394 && (x - 200) % 34 <= 22;
    const picture = { width: W, height: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => i % 4 === 3 ? 255 : letter((i >> 2) % W, (i >> 2) / W | 0) ? 255 : shade((i >> 2) / W | 0)) };
    const mask = new Uint8Array(W * H);
    for (let y = 155; y < 245; y++) for (let x = 150; x < 450; x++) mask[y * W + x] = 1;
    const tight = pickMark(picture, mask);
    await inpaint(picture, tight || mask);
    let worst = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) worst = Math.max(worst, Math.abs(picture.data[(y * W + x) * 4] - shade(y)));
    assert.ok(worst <= 12, `a pixel is ${worst} away from the backdrop`);
  });
  await test('image repair: a soft glow or shadow around lettering leaves no haze', async () => {
    const W = 600, H = 400, shade = y => 200 - Math.round(y * .3);
    for (const edge of [255, 0]) {
      const picture = { width: W, height: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => {
        if (i % 4 === 3) return 255;
        const x = (i >> 2) % W, y = (i >> 2) / W | 0;
        let d = Infinity;
        for (let x0 = 200; x0 < 394; x0 += 34) d = Math.min(d, Math.max(x0 - x, x - x0 - 22, 180 - y, y - 222, 0));
        const a = d === 0 ? 1 : d <= 10 ? (1 - d / 11) * (edge ? 1 : .7) : 0;
        return shade(y) * (1 - a) + (d === 0 ? 255 : edge) * a;
      }) };
      const mask = new Uint8Array(W * H);
      for (let y = 155; y < 245; y++) for (let x = 150; x < 450; x++) mask[y * W + x] = 1;
      const tight = pickMark(picture, mask);
      assert.ok(tight, 'the lettering was not found');
      await inpaint(picture, tight);
      let worst = 0;
      for (let p = 0; p < W * H; p++) worst = Math.max(worst, Math.abs(picture.data[p * 4] - shade(p / W | 0)));
      assert.ok(worst <= 12, `${edge ? 'glow' : 'shadow'} left a pixel ${worst} away from the backdrop`);
    }
  });
  await test('image repair: white lettering is still picked with a pale backdrop edge nearby', async () => {
    const W = 600, H = 400, letter = (x, y) => y >= 180 && y <= 222 && x >= 200 && x < 394 && (x - 200) % 34 <= 22;
    const picture = { width: W, height: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => {
      if (i % 4 === 3) return 255;
      const x = (i >> 2) % W, y = (i >> 2) / W | 0;
      return letter(x, y) ? 255 : x < 110 ? 232 : [30, 80, 140][i % 4];
    }) };
    const mask = new Uint8Array(W * H);
    for (let y = 155; y < 245; y++) for (let x = 150; x < 450; x++) mask[y * W + x] = 1;
    assert.ok(pickMark(picture, mask), 'the lettering was not found');
  });
  await test('image repair: the faint tail of a wide, offset shadow is cleared too', async () => {
    const W = 600, H = 400, sigma = 6, R = sigma * 3, shade = y => 150 - y / H * 100;
    const letter = new Float32Array(W * H);
    for (let y = 180; y < 222; y++) for (let x0 = 200; x0 < 394; x0 += 34) letter.fill(1, y * W + x0, y * W + x0 + 22);
    const kernel = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma))), total = kernel.reduce((a, b) => a + b);
    const blur = (from, step) => from.map((_, p) => kernel.reduce((sum, k, i) => sum + k * (from[p + (i - R) * step] || 0), 0) / total);
    const shadow = blur(blur(letter, 1), W);
    const picture = { width: W, height: H, data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => {
      const p = i >> 2;
      return i % 4 === 3 ? 255 : letter[p] ? 255 : shade(p / W | 0) * (1 - (shadow[p - 3 * W - 3] || 0));
    }) };
    const mask = new Uint8Array(W * H);
    for (let y = 155; y < 245; y++) mask.fill(1, y * W + 135, y * W + 465);
    await inpaint(picture, pickMark(picture, mask));
    let worst = 0;
    for (let p = 0; p < W * H; p++) worst = Math.max(worst, Math.abs(picture.data[p * 4] - shade(p / W | 0)));
    assert.ok(worst <= 12, `a pixel is ${Math.round(worst)} away from the backdrop`);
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
