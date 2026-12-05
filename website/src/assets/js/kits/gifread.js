// Reads the frames of a GIF, put together as a viewer would show them. No browser needed.
export function readGif(bytes, { most = 90e6 } = {}) {
  let at = 0;
  const byte = () => { if (at >= bytes.length) throw new Error('This GIF is cut off or damaged.'); return bytes[at++]; };
  const word = () => byte() | byte() << 8;
  if (String.fromCharCode(...bytes.subarray(0, 3)) !== 'GIF') throw new Error('That is not a GIF.');
  at = 6;
  const width = word(), height = word(), packed = byte(); at += 2;
  const table = n => { const t = bytes.subarray(at, at + n * 3); at += n * 3; return t; };
  const global = packed & 128 ? table(2 << (packed & 7)) : null;
  const blocks = () => { const parts = []; for (let n = byte(); n; n = byte()) { parts.push(bytes.subarray(at, at + n)); at += n; } return parts; };
  if (!width || !height || width * height > 40e6) throw new Error('This GIF has an impossible size.');
  const screen = new Uint8ClampedArray(width * height * 4), frames = [];
  let delay = 0, clear = -1, disposal = 0, total = 0;

  const unpack = (data, minimum, count) => {
    const out = new Uint8Array(count), prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
    const reset = 1 << minimum, stop = reset + 1;
    let size = minimum + 1, next = stop + 1, bits = 0, held = 0, read = 0, written = 0, previous = -1, first = 0;
    for (let i = 0; i < reset; i++) { prefix[i] = -1; suffix[i] = i; }
    while (written < count) {
      while (held < size) { if (read >= data.length) return out; bits |= data[read++] << held; held += 8; }
      let code = bits & ((1 << size) - 1); bits >>>= size; held -= size;
      if (code === reset) { size = minimum + 1; next = stop + 1; previous = -1; continue; }
      if (code === stop || code > next || (previous < 0 && code >= reset)) break;
      let depth = 0, walk = code;
      if (code === next) { stack[depth++] = first; walk = previous; }
      while (walk >= reset) { stack[depth++] = suffix[walk]; walk = prefix[walk]; }
      first = suffix[walk]; stack[depth++] = first;
      while (depth && written < count) out[written++] = stack[--depth];
      if (previous >= 0 && next < 4096) { prefix[next] = previous; suffix[next] = first; next++; if (next === 1 << size && size < 12) size++; }
      previous = code;
    }
    return out;
  };

  while (at < bytes.length) {
    const kind = byte();
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = byte(), parts = blocks();
      if (label === 0xf9 && parts[0]) { const p = parts[0]; disposal = (p[0] >> 2) & 7; delay = (p[1] | p[2] << 8) * 10; clear = p[0] & 1 ? p[3] : -1; }
      continue;
    }
    if (kind !== 0x2c) break;
    const x = word(), y = word(), w = word(), h = word(), flags = byte();
    const colours = flags & 128 ? table(2 << (flags & 7)) : global;
    const minimum = byte(), parts = blocks();
    if (!colours || minimum < 2 || minimum > 11 || w * h > 40e6) throw new Error('This GIF is damaged.');
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((o, p) => { data.set(p, o); return o + p.length; }, 0);
    const pixels = unpack(data, minimum, w * h);
    total += width * height;
    if (total > most) throw new Error('This animation is too large for the browser’s memory.');
    const before = disposal === 3 ? screen.slice() : null;
    const rows = [];
    if (flags & 64) for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let r = start; r < h; r += step) rows.push(r);
    for (let r = 0; r < h; r++) {
      const line = flags & 64 ? rows[r] : r;
      if (y + line >= height) continue;
      for (let c = 0; c < w && x + c < width; c++) {
        const index = pixels[r * w + c];
        if (index === clear) continue;
        const to = ((y + line) * width + x + c) * 4;
        screen[to] = colours[index * 3]; screen[to + 1] = colours[index * 3 + 1]; screen[to + 2] = colours[index * 3 + 2]; screen[to + 3] = 255;
      }
    }
    frames.push({ data: screen.slice(), delay });
    if (disposal === 2) for (let r = y; r < Math.min(height, y + h); r++) screen.fill(0, (r * width + x) * 4, (r * width + Math.min(width, x + w)) * 4);
    else if (before) screen.set(before);
    delay = 0; clear = -1; disposal = 0;
  }
  if (!frames.length) throw new Error('This GIF has no pictures in it.');
  return { width, height, frames };
}
