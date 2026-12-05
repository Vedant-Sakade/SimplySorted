// Sound as plain numbers: { rate, ch: [Float32Array, ...] }. No browser needed, so Node can test it.
const MOST = 160e6; // samples over all channels, about 28 minutes of stereo

export const frames = s => s.ch[0]?.length || 0;
export const seconds = s => frames(s) / s.rate;
export const silence = (rate, channels, length) => {
  if (!(length * channels <= MOST)) throw new Error('That is too much sound for the browser’s memory. Use a shorter piece.');
  return { rate, ch: Array.from({ length: channels }, () => new Float32Array(Math.max(0, Math.round(length)))) };
};
const mapped = (s, fn) => ({ rate: s.rate, ch: s.ch.map(fn) });

/* WAV */
export function wav(s, bits = 16) {
  const channels = s.ch.length, n = frames(s), each = bits / 8, size = n * channels * each;
  const out = new Uint8Array(44 + size + (size & 1)), view = new DataView(out.buffer);
  const text = (at, word) => [...word].forEach((c, i) => { out[at + i] = c.charCodeAt(0); });
  text(0, 'RIFF'); view.setUint32(4, out.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, bits === 32 ? 3 : 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, s.rate, true); view.setUint32(28, s.rate * channels * each, true); view.setUint16(32, channels * each, true); view.setUint16(34, bits, true);
  text(36, 'data'); view.setUint32(40, size, true);
  const top = 2 ** (bits - 1);
  let at = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) {
    const x = s.ch[c][i];
    if (bits === 32) view.setFloat32(at, x, true);
    else {
      const v = Math.max(-top, Math.min(top - 1, Math.round(x * top)));
      if (bits === 16) view.setInt16(at, v, true);
      else { view.setUint16(at, v & 0xffff, true); view.setInt8(at + 2, v >> 16); }
    }
    at += each;
  }
  return out;
}

/* making sound */
const TAU = Math.PI * 2;
const SHAPES = {
  sine: p => Math.sin(TAU * p),
  square: p => p < .5 ? 1 : -1,
  triangle: p => 1 - 4 * Math.abs(((p + .25) % 1) - .5),
  sawtooth: p => 2 * ((p + .5) % 1) - 1,
};
// A few thousandths of a second of fade at both ends, so nothing clicks.
const soften = (data, rate, time = .008) => {
  const n = Math.min(Math.round(rate * time), data.length >> 1);
  for (let i = 0; i < n; i++) { data[i] *= i / n; data[data.length - 1 - i] *= i / n; }
  return data;
};
const oscillate = (data, rate, shape, frequency, level) => {
  let phase = 0;
  const wave = SHAPES[shape] || SHAPES.sine, moving = typeof frequency === 'function';
  for (let i = 0; i < data.length; i++) {
    data[i] = wave(phase) * level;
    phase = (phase + (moving ? frequency(i / rate) : frequency) / rate) % 1;
  }
  return data;
};
export function tone({ shape = 'sine', frequency, length, level = .5, rate = 44100 }) {
  const s = silence(rate, 1, length * rate);
  soften(oscillate(s.ch[0], rate, shape, frequency, level), rate);
  return s;
}
export function sweep({ from, to, length, level = .5, curve = 'log', rate = 44100 }) {
  const s = silence(rate, 1, length * rate);
  const at = curve === 'log' ? t => from * (to / from) ** (t / length) : t => from + (to - from) * t / length;
  soften(oscillate(s.ch[0], rate, 'sine', at, level), rate);
  return s;
}
export function noise({ kind = 'white', length, level = .5, rate = 44100, random = Math.random }) {
  const s = silence(rate, 1, length * rate), d = s.ch[0];
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, low = 0;
  for (let i = 0; i < d.length; i++) {
    const white = random() * 2 - 1;
    if (kind === 'pink') { // Paul Kellet's filter: equal power in every octave
      b0 = .99886 * b0 + white * .0555179; b1 = .99332 * b1 + white * .0750759; b2 = .969 * b2 + white * .153852;
      b3 = .8665 * b3 + white * .3104856; b4 = .55 * b4 + white * .5329522; b5 = -.7616 * b5 - white * .016898;
      d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * .5362; b6 = white * .115926;
    } else if (kind === 'brown') { low = (low + .02 * white) / 1.02; d[i] = low; }
    else d[i] = white;
  }
  const top = peak(s) || 1;
  for (let i = 0; i < d.length; i++) d[i] *= level / top;
  soften(d, rate);
  return s;
}
export function binaural({ carrier, beat, length, level = .4, rate = 44100 }) {
  const s = silence(rate, 2, length * rate);
  soften(oscillate(s.ch[0], rate, 'sine', carrier, level), rate, .05);
  soften(oscillate(s.ch[1], rate, 'sine', carrier + beat, level), rate, .05);
  return s;
}
export const KEYS = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], A: [697, 1633], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], B: [770, 1633], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], C: [852, 1633], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477], D: [941, 1633] };
export function dtmf({ digits, on = .12, off = .08, level = .6, rate = 44100 }) {
  const keys = [...String(digits).toUpperCase().replace(/[\s().+-]/g, '')];
  if (!keys.length) throw new Error('Type at least one digit.');
  const bad = keys.find(k => !KEYS[k]);
  if (bad) throw new Error(`There is no telephone key for “${bad}”. Use 0 to 9, *, # and A to D.`);
  if (keys.length > 200) throw new Error('Use 200 keys or fewer.');
  const s = silence(rate, 1, keys.length * (on + off) * rate), d = s.ch[0];
  keys.forEach((key, k) => {
    const part = new Float32Array(Math.round(on * rate)), [low, high] = KEYS[key];
    for (let i = 0; i < part.length; i++) part[i] = (Math.sin(TAU * low * i / rate) + Math.sin(TAU * high * i / rate)) * level / 2;
    d.set(soften(part, rate, .004), Math.round(k * (on + off) * rate));
  });
  return s;
}
export function metronome({ bpm, beats = 4, length, level = .7, rate = 44100 }) {
  const s = silence(rate, 1, length * rate), d = s.ch[0], step = 60 / bpm * rate;
  for (let k = 0; Math.round(k * step) < d.length; k++) {
    const at = Math.round(k * step), accent = beats > 1 && k % beats === 0, pitch = accent ? 1760 : 1175;
    for (let i = 0; i < rate * .06 && at + i < d.length; i++) d[at + i] = Math.sin(TAU * pitch * i / rate) * Math.exp(-i / (rate * .012)) * level * (accent ? 1 : .7) * Math.min(1, i / 20);
  }
  return s;
}

/* changing sound */
export function slice(s, start = 0, end = seconds(s)) {
  const a = Math.max(0, Math.round(start * s.rate)), b = Math.min(frames(s), Math.round(end * s.rate));
  if (!(b > a)) throw new Error(`The end has to come after the start. The sound is ${seconds(s).toFixed(2)} seconds long.`);
  return mapped(s, c => c.slice(a, b));
}
export const peak = s => { let top = 0; for (const c of s.ch) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > top) top = v; } return top; };
export const rms = s => { let sum = 0, n = 0; for (const c of s.ch) { for (let i = 0; i < c.length; i++) sum += c[i] * c[i]; n += c.length; } return n ? Math.sqrt(sum / n) : 0; };
export const decibels = x => x > 0 ? 20 * Math.log10(x) : -Infinity;
export function gain(s, factor) {
  let clipped = 0;
  const out = mapped(s, c => { const d = new Float32Array(c.length); for (let i = 0; i < c.length; i++) { const v = c[i] * factor; if (v > 1 || v < -1) clipped++; d[i] = Math.max(-1, Math.min(1, v)); } return d; });
  return { sound: out, clipped };
}
export function fade(s, fadeIn = 0, fadeOut = 0, shape = 'linear') {
  const n = frames(s), a = Math.min(n, Math.round(fadeIn * s.rate)), b = Math.min(n, Math.round(fadeOut * s.rate));
  const curve = shape === 'smooth' ? x => (1 - Math.cos(Math.PI * x)) / 2 : x => x;
  return mapped(s, c => { const d = c.slice(); for (let i = 0; i < a; i++) d[i] *= curve(i / a); for (let i = 0; i < b; i++) d[n - 1 - i] *= curve(i / b); return d; });
}
export const reverse = s => mapped(s, c => c.slice().reverse());
export function normalize(s, target = -1) {
  const top = peak(s);
  if (!top) throw new Error('This sound is completely silent, so there is nothing to make louder.');
  const factor = 10 ** (target / 20) / top;
  return { sound: gain(s, factor).sound, change: decibels(factor) };
}
// Stretches of quiet that last at least `least` seconds, as [start, end] frames.
export function quiet(s, { below = -45, least = .5 } = {}) {
  const n = frames(s), step = Math.max(1, Math.round(s.rate * .01)), limit = 10 ** (below / 20), found = [];
  let from = -1;
  for (let at = 0; at <= n; at += step) {
    let loud = at >= n;
    for (let c = 0; c < s.ch.length && !loud; c++) for (let i = at; i < Math.min(n, at + step); i++) if (Math.abs(s.ch[c][i]) > limit) { loud = true; break; }
    if (!loud && from < 0) from = at;
    if (loud && from >= 0) { const to = Math.min(at, n); if (to - from >= least * s.rate) found.push([from, to]); from = -1; }
  }
  if (from >= 0 && n - from >= least * s.rate) found.push([from, n]);
  return found;
}
export function trimQuiet(s, { below = -45, least = .5, spare = .1, where = 'all' } = {}) {
  const n = frames(s), pad = Math.round(spare * s.rate);
  let cuts = quiet(s, { below, least });
  if (where === 'ends') cuts = cuts.filter(([a, b]) => a === 0 || b === n);
  cuts = cuts.map(([a, b]) => [a === 0 ? 0 : a + pad, b === n ? n : b - pad]).filter(([a, b]) => b > a);
  const keep = []; let at = 0;
  for (const [a, b] of cuts) { if (a > at) keep.push([at, a]); at = b; }
  if (at < n) keep.push([at, n]);
  const length = keep.reduce((sum, [a, b]) => sum + b - a, 0);
  if (!length) throw new Error('Everything is below that level. Choose a lower threshold.');
  const out = silence(s.rate, s.ch.length, length);
  out.ch.forEach((d, c) => { let to = 0; for (const [a, b] of keep) { d.set(s.ch[c].subarray(a, b), to); to += b - a; } });
  return { sound: out, cuts: cuts.length, removed: (n - length) / s.rate };
}
export function channels(s, mode) {
  const [l, r = l] = s.ch;
  if (mode === 'mono') {
    const d = new Float32Array(frames(s));
    for (const c of s.ch) for (let i = 0; i < d.length; i++) d[i] += c[i] / s.ch.length;
    return { rate: s.rate, ch: [d] };
  }
  if (mode === 'left') return { rate: s.rate, ch: [l.slice()] };
  if (mode === 'right') return { rate: s.rate, ch: [r.slice()] };
  if (mode === 'swap') return { rate: s.rate, ch: [r.slice(), l.slice()] };
  if (mode === 'stereo') return { rate: s.rate, ch: [l.slice(), r.slice()] };
  return s;
}

// Reads the sound at `step` input samples per output sample, with a windowed-sinc filter.
const TAPS = 16, FINE = 256;
function read(data, step, length) {
  const cut = Math.min(1, 1 / step), half = Math.ceil(TAPS / cut), table = new Float32Array(half * FINE + 2);
  for (let i = 0; i <= half * FINE; i++) {
    const x = i / FINE, window = .42 + .5 * Math.cos(Math.PI * x / half) + .08 * Math.cos(TAU * x / half), a = Math.PI * x * cut;
    table[i] = cut * (a ? Math.sin(a) / a : 1) * window;
  }
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const at = i * step, base = Math.floor(at);
    let sum = 0;
    for (let k = Math.max(0, base - half + 1); k <= Math.min(data.length - 1, base + half); k++) {
      const x = Math.abs(at - k) * FINE, j = x | 0;
      if (j < half * FINE) sum += data[k] * (table[j] + (table[j + 1] - table[j]) * (x - j));
    }
    out[i] = sum;
  }
  return out;
}
export function resample(s, rate) {
  if (rate === s.rate) return s;
  const length = Math.round(frames(s) * rate / s.rate);
  if (length * s.ch.length > MOST) throw new Error('That is too much sound for the browser’s memory. Use a shorter piece.');
  return { rate, ch: s.ch.map(c => read(c, s.rate / rate, length)) };
}
// Faster or slower like a tape: the pitch moves with the speed.
export function speed(s, factor) {
  const length = Math.round(frames(s) / factor);
  if (length * s.ch.length > MOST) throw new Error('That would make too much sound for the browser’s memory.');
  return { rate: s.rate, ch: s.ch.map(c => read(c, factor, length)) };
}
// Faster or slower at the same pitch (WSOLA): short overlapping pieces, each moved a little
// so that its waves line up with the piece before.
export function stretch(s, factor) {
  if (factor === 1) return s;
  const n = frames(s), size = Math.max(64, Math.round(s.rate * .04) & ~1), hop = size / 2, reach = Math.round(s.rate * .012);
  const length = Math.round(n / factor);
  const out = silence(s.rate, s.ch.length, length);
  const guide = s.ch.length > 1 ? channels(s, 'mono').ch[0] : s.ch[0];
  const window = Float32Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(TAU * i / size));
  const weight = new Float32Array(length);
  const likeness = (a, b, skip) => {
    let dot = 0, energy = 1e-9;
    for (let i = 0; i < hop; i += skip) { const y = guide[b + i] || 0; dot += (guide[a + i] || 0) * y; energy += y * y; }
    return dot / Math.sqrt(energy);
  };
  let previous = null;
  for (let start = -hop; start < length; start += hop) {
    const ideal = Math.round(start * factor);
    let from = ideal;
    if (previous !== null) {
      const wanted = previous + hop;
      let best = -Infinity;
      for (let d = -reach; d <= reach; d += 3) { const score = likeness(wanted, ideal + d, 4); if (score > best) { best = score; from = ideal + d; } }
      const rough = from; best = -Infinity;
      for (let d = -2; d <= 2; d++) { const score = likeness(wanted, rough + d, 2); if (score > best) { best = score; from = rough + d; } }
    }
    previous = from;
    for (let i = Math.max(0, -start); i < size && start + i < length; i++) weight[start + i] += window[i];
    for (let c = 0; c < s.ch.length; c++) {
      const source = s.ch[c], target = out.ch[c];
      for (let i = Math.max(0, -start); i < size && start + i < length; i++) target[start + i] += (source[from + i] || 0) * window[i];
    }
  }
  for (const c of out.ch) for (let i = 0; i < length; i++) if (weight[i] > 1e-6) c[i] /= weight[i];
  return out;
}
// Higher or lower at the same length.
export function pitch(s, semitones) {
  if (!semitones) return s;
  const ratio = 2 ** (semitones / 12);
  const longer = stretch(s, 1 / ratio), out = speed(longer, ratio), n = frames(s);
  return mapped(out, c => { if (c.length === n) return c; const d = new Float32Array(n); d.set(c.subarray(0, n)); return d; });
}
export function join(list, { gap = 0, cross = 0 } = {}) {
  const rate = Math.max(...list.map(s => s.rate)), count = Math.max(...list.map(s => s.ch.length));
  const parts = list.map(s => { const r = resample(s, rate); return { rate, ch: Array.from({ length: count }, (_, c) => r.ch[c] || r.ch[0]) }; });
  const space = Math.round(gap * rate);
  const overlap = parts.slice(1).map((p, i) => space ? 0 : Math.min(Math.round(cross * rate), frames(p) >> 1, frames(parts[i]) >> 1));
  const total = parts.reduce((sum, p) => sum + frames(p), 0) + space * (parts.length - 1) - overlap.reduce((a, b) => a + b, 0);
  const out = silence(rate, count, total);
  let at = 0;
  parts.forEach((p, k) => {
    const into = k ? overlap[k - 1] : 0, away = k < parts.length - 1 ? overlap[k] : 0, n = frames(p);
    out.ch.forEach((d, c) => {
      for (let i = 0; i < n; i++) {
        const level = i < into ? i / into : i >= n - away ? (n - i) / away : 1;
        d[at + i] += p.ch[c][i] * level;
      }
    });
    at += n - away + space;
  });
  return out;
}

/* looking at sound */
export function outline(s, columns) {
  const n = frames(s);
  return s.ch.map(c => Array.from({ length: columns }, (_, x) => {
    const a = Math.floor(x * n / columns), b = Math.max(a + 1, Math.floor((x + 1) * n / columns));
    let low = 0, high = 0;
    for (let i = a; i < b && i < n; i++) { if (c[i] < low) low = c[i]; if (c[i] > high) high = c[i]; }
    return [low, high];
  }));
}
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = -TAU / len, wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = i; k < i + len / 2; k++) {
        const m = k + len / 2, xr = re[m] * cr - im[m] * ci, xi = re[m] * ci + im[m] * cr;
        re[m] = re[k] - xr; im[m] = im[k] - xi; re[k] += xr; im[k] += xi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}
// Loudness in decibels for each column of time and each band of frequency.
export function spectrum(s, columns, size = 2048) {
  const mono = s.ch.length > 1 ? channels(s, 'mono').ch[0] : s.ch[0];
  const window = Float32Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(TAU * i / size));
  return Array.from({ length: columns }, (_, x) => {
    const from = Math.round((x + .5) * mono.length / columns - size / 2), re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) re[i] = (mono[from + i] || 0) * window[i];
    fft(re, im);
    return Float32Array.from({ length: size / 2 }, (_, k) => decibels(Math.hypot(re[k], im[k]) * 4 / size));
  });
}
