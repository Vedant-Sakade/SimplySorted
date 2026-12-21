import * as D from '../src/assets/js/kits/dsp.js';
import { moment, clock } from '../src/assets/js/kits/media.js';

export default async ({ test, call, assert, tools }) => {
  const near = (a, b, tolerance, what = '') => assert.ok(Math.abs(a - b) <= tolerance, `${what} ${a} is not within ${tolerance} of ${b}`);
  // Rising zero crossings a second: the pitch of a steady tone, ignoring the ends.
  const pitchOf = (s, c = 0) => {
    const d = s.ch[c], a = d.length * .1 | 0, b = d.length * .9 | 0;
    let first = -1, last = 0, count = 0;
    for (let i = a + 1; i < b; i++) if (d[i - 1] < 0 && d[i] >= 0) { const x = i - 1 + d[i - 1] / (d[i - 1] - d[i]); if (first < 0) first = x; else count++; last = x; }
    return count * s.rate / (last - first);
  };
  const strength = (data, rate, hz) => { let re = 0, im = 0; for (let i = 0; i < data.length; i++) { re += data[i] * Math.cos(2 * Math.PI * hz * i / rate); im += data[i] * Math.sin(2 * Math.PI * hz * i / rate); } return 2 * Math.hypot(re, im) / data.length; };
  // Reads a WAV back without using the code that wrote it.
  const parse = async blob => {
    const b = Buffer.from(await blob.arrayBuffer());
    assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(4), b.length - 8);
    const format = b.readUInt16LE(20), count = b.readUInt16LE(22), rate = b.readUInt32LE(24), bits = b.readUInt16LE(34), size = b.readUInt32LE(40), each = bits / 8, n = size / each / count;
    const ch = Array.from({ length: count }, () => new Float32Array(n));
    for (let i = 0; i < n; i++) for (let c = 0; c < count; c++) { const at = 44 + (i * count + c) * each; ch[c][i] = format === 3 ? b.readFloatLE(at) : bits === 16 ? b.readInt16LE(at) / 32768 : b.readIntLE(at, 3) / 8388608; }
    return { rate, ch, bits };
  };
  const out = async (id, given) => parse((await call(id, given)).media.blob);
  const asFile = (s, name = 'tone.wav', bits = 16) => new File([D.wav(s, bits)], name, { type: 'audio/wav' });
  const A = D.tone({ frequency: 440, length: 2, level: .5, rate: 8000 });

  await test('tone-generator: the pitch, length and volume asked for', async () => {
    const s = await out('tone-generator', { frequency: 1000, length: 1, volume: 50 });
    assert.equal(D.frames(s), 44100); near(pitchOf(s), 1000, .5); near(D.peak(s), .5, .01);
  });
  await test('tone-generator: every wave shape', async () => { for (const shape of ['square', 'triangle', 'sawtooth']) { const s = await out('tone-generator', { shape, frequency: 100, length: 1 }); near(pitchOf(s), 100, .5, shape); } });
  await test('noise-generator: pink and brown lean to the low end', async () => {
    const share = async kind => { const s = await out('noise-generator', { kind, length: 1, volume: 50 }); near(D.peak(s), .5, .02, kind); const d = s.ch[0]; let step = 0, all = 0; for (let i = 1; i < d.length; i++) { step += (d[i] - d[i - 1]) ** 2; all += d[i] ** 2; } return step / all; };
    const [w, p, b] = [await share('white'), await share('pink'), await share('brown')];
    assert.ok(w > 1.8 && p < w / 2 && b < p / 3, `${w} ${p} ${b}`);
  });
  await test('frequency-sweep: climbs', async () => { const s = await out('frequency-sweep', { from: 100, to: 1000, length: 4, curve: 'linear' }); near(pitchOf(D.slice(s, 0, .4)), 145, 8); near(pitchOf(D.slice(s, 3.6, 4)), 955, 8); });
  await test('binaural-beats: a different tone in each ear', async () => { const s = await out('binaural-beats', { carrier: 200, beat: 10, length: 2 }); assert.equal(s.ch.length, 2); near(pitchOf(s, 0), 200, .3); near(pitchOf(s, 1), 210, .3); });
  await test('dtmf-generator: the two tones of each key', async () => {
    const s = await out('dtmf-generator', { digits: '1#', on: 100, off: 50, volume: 80 });
    for (const [i, key] of ['1', '#'].entries()) {
      const part = D.slice(s, i * .15 + .01, i * .15 + .09).ch[0];
      for (const hz of [697, 770, 852, 941, 1209, 1336, 1477]) { const v = strength(part, 44100, hz); D.KEYS[key].includes(hz) ? assert.ok(v > .3, `${key} ${hz} ${v}`) : assert.ok(v < .08, `${key} ${hz} ${v}`); }
    }
    await assert.rejects(async () => call('dtmf-generator', { digits: '12x' }), /no telephone key/);
  });
  await test('metronome: clicks on the beat, whole bars', async () => {
    const s = await out('metronome', { bpm: 120, beats: 4, length: 5 });
    near(D.seconds(s) % 2, 0, .001);
    const d = s.ch[0], loud = at => D.peak({ ch: [d.subarray(at * 44100 | 0, (at + .02) * 44100 | 0)] });
    assert.ok(loud(0) > loud(.5) && loud(.5) > .2 && loud(.25) < .01);
  });
  await test('audio-trimmer: keeps or cuts the part', async () => {
    const f = asFile(A);
    near(D.seconds(await out('audio-trimmer', { files: f, start: '0.5', end: '0:01.25' })), .75, .001);
    near(D.seconds(await out('audio-trimmer', { files: f, start: '0.5', end: '1.25', what: 'remove' })), 1.25, .001);
    await assert.rejects(call('audio-trimmer', { files: f, start: '3' }), /after the start/);
  });
  await test('audio-trimmer: fades and volume on the finished piece', async () => {
    const s = await out('audio-trimmer', { files: asFile(A), volume: 50, rise: .5 });
    near(D.peak(s), .25, .001);
    assert.ok(D.peak(D.slice(s, 0, .02)) < .02);
  });
  await test('audio-volume: decibels and the clipping warning', async () => {
    const f = asFile(A); near(D.peak(await out('audio-volume', { files: f, amount: -6.0206 })), .25, .001);
    assert.match((await call('audio-volume', { files: f, amount: 12 })).note, /distort/);
  });
  await test('audio-fade: quiet at both ends, untouched in the middle', async () => { const s = await out('audio-fade', { files: asFile(A), start: .5, end: .5 }); assert.ok(D.peak(D.slice(s, 0, .02)) < .02 && D.peak(D.slice(s, 1.98, 2)) < .02); near(D.peak(D.slice(s, .9, 1.1)), .5, .005); });
  await test('audio-speed: shorter and higher', async () => { const s = await out('audio-speed', { files: asFile(A), factor: 1.25 }); near(D.seconds(s), 1.6, .002); near(pitchOf(s), 550, 1); near(D.rms(D.slice(s, .2, 1.4)), .3536, .005); });
  await test('audio-tempo: shorter, same pitch, no dips', async () => {
    for (const factor of [.5, 1.25, 2]) {
      const s = await out('audio-tempo', { files: asFile(A), factor }); near(D.seconds(s), 2 / factor, .002, factor); near(pitchOf(s), 440, 2, factor);
      for (let t = .1; t < D.seconds(s) - .2; t += .05) assert.ok(D.rms(D.slice(s, t, t + .05)) > .3, `dip at ${t} for ${factor}`);
    }
  });
  await test('audio-pitch: same length, new pitch', async () => { for (const steps of [12, 3, -5]) { const s = await out('audio-pitch', { files: asFile(A), steps }); near(D.seconds(s), 2, .001); near(pitchOf(s), 440 * 2 ** (steps / 12), 3, steps); } });
  await test('reverse-audio: the end comes first', async () => { const ramp = { rate: 8000, ch: [Float32Array.from({ length: 800 }, (_, i) => i / 1600)] }; const s = await out('reverse-audio', { files: asFile(ramp) }); near(s.ch[0][0], 799 / 1600, .001); near(s.ch[0][799], 0, .001); });
  await test('normalize-audio: to the level asked for', async () => { near(D.decibels(D.peak(await out('normalize-audio', { files: asFile(A), target: -3 }))), -3, .02); await assert.rejects(call('normalize-audio', { files: asFile(D.silence(8000, 1, 800)) }), /silent/); });
  await test('remove-silence: cuts the gap, leaves a margin', async () => {
    const gapped = D.join([D.slice(A, 0, 1), D.slice(A, 0, 1)], { gap: 2 });
    const r = await call('remove-silence', { files: asFile(gapped), spare: .1 }); const s = await parse(r.media.blob);
    near(D.seconds(s), 2.2, .05); assert.equal(r.rows.find(x => x[0] === 'Gaps cut')[1], 1);
  });
  await test('stereo-to-mono: mix, one side, swap', async () => {
    const two = { rate: 8000, ch: [new Float32Array(800).fill(.5), new Float32Array(800).fill(-.25)] }, f = asFile(two);
    near((await out('stereo-to-mono', { files: f, mode: 'mono' })).ch[0][9], .125, .001);
    near((await out('stereo-to-mono', { files: f, mode: 'right' })).ch[0][9], -.25, .001);
    near((await out('stereo-to-mono', { files: f, mode: 'swap' })).ch[0][9], -.25, .001);
  });
  await test('audio-converter: bit depth, rate and channels', async () => {
    for (const bits of ['16', '24', '32']) { const s = await out('audio-converter', { files: asFile(A), bits, rate: '16000', mix: 'stereo' }); assert.deepEqual([s.bits, s.rate, s.ch.length, D.frames(s)], [Number(bits), 16000, 2, 32000]); near(pitchOf(s), 440, .5); near(D.peak(s), .5, .01); }
  });
  await test('audio-converter: reads 24 bit and float files', async () => { for (const bits of [24, 32]) near(D.peak(await out('audio-converter', { files: asFile(A, 'a.wav', bits) })), .5, .001); });
  await test('audio-joiner: one after another, with a gap or a blend', async () => {
    const files = [asFile(A, 'a.wav'), asFile(D.tone({ frequency: 200, length: 1, rate: 16000 }), 'b.wav')];
    const s = await out('audio-joiner', { files, gap: .5 }); assert.equal(s.rate, 16000); near(D.seconds(s), 3.5, .001);
    near(D.seconds(await out('audio-joiner', { files, cross: .25 })), 2.75, .001);
    await assert.rejects(call('audio-joiner', { files: files.slice(1) }), /two files/);
  });
  await test('audio-inspector: facts from the file itself', async () => { const r = await call('audio-inspector', { files: asFile(A) }); assert.match(r.table.rows[0].join(' '), /Sound pcm-s16 8,000 Hz, mono/); assert.ok(r.rows.some(x => x[0] === 'Length' && x[1] === '0:02.00')); assert.ok(r.rows.some(x => x[1] === '-6.0 dBFS')); });
  await test('extract-audio: copies the sound out of a file untouched', async () => {
    const { execFileSync } = await import('node:child_process'), fs = await import('node:fs');
    const ff = `${process.env.HOME}/.local/bin/ffmpeg`;
    if (!fs.existsSync(ff)) return;
    for (const [codec, ext] of [['libmp3lame', 'mp3'], ['aac', 'm4a'], ['libopus', 'ogg'], ['flac', 'flac']]) {
      const data = execFileSync(ff, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', codec, '-f', ext === 'm4a' ? 'adts' : ext, '-'], { maxBuffer: 1 << 26 });
      const r = await call('extract-audio', { files: new File([data], `in.${ext === 'm4a' ? 'aac' : ext}`), format: 'copy' });
      assert.ok(r.media.blob.size > 2000 && r.media.name.endsWith(ext), `${ext} ${r.media.blob.size} ${r.media.name}`);
    }
  });
  await test('gif frames are read back as drawn', async () => {
    const { readGif } = await import('../src/assets/js/kits/gifread.js');
    const gifenc = await import('gifenc'), { GIFEncoder } = gifenc.default?.GIFEncoder ? gifenc.default : gifenc;
    const w = 37, h = 23, palette = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255]];
    const pictures = [0, 1, 2].map(k => Uint8Array.from({ length: w * h }, (_, i) => (i * 7 + k * 3 + (i / w | 0)) % 4));
    const gif = GIFEncoder(); pictures.forEach(p => gif.writeFrame(p, w, h, { palette, delay: 120 })); gif.finish();
    const out = readGif(gif.bytes());
    assert.deepEqual([out.width, out.height, out.frames.length, out.frames[1].delay], [w, h, 3, 120]);
    out.frames.forEach((f, k) => pictures[k].forEach((c, i) => assert.deepEqual([...f.data.subarray(i * 4, i * 4 + 3)], palette[c], `frame ${k} pixel ${i}`)));
    assert.throws(() => readGif(new Uint8Array([1, 2, 3])), /not a GIF/);
  });
  await test('audio times', () => { assert.deepEqual([moment('', 7), moment('90', 0), moment('1:30', 0), moment('1:00:01.5', 0)], [7, 90, 90, 3601.5]); assert.equal(clock(3601.5), '1:00:01.50'); assert.throws(() => moment('soon', 0), /minutes and seconds/); });
};
