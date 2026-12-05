// ZIP writing and reading.
import { Zip, ZipPassThrough, deflateSync, unzip } from '../vendor/fflate.js';

const ALREADY_SMALL = /\.(jpe?g|png|gif|webp|heic|avif|mp[34]|m4[av]|mov|mkv|webm|zip|rar|7z|gz|docx|xlsx|pptx|dmg)$/i;
// Larger files are stored as they are, read in small pieces, to keep memory low.
const LARGEST_TO_SHRINK = 64 * 1024 * 1024;

// Compresses a whole file in one go. fflate 0.8.3's piece-by-piece compressor
// (ZipDeflate) wrote broken data for some files, so it is not used.
class Shrunk extends ZipPassThrough {
  constructor(name) { super(name); this.compression = 8; }
  process(chunk, final) { this.ondata(null, deflateSync(chunk, { level: 6 }), final); }
}

export async function zipBlob(entries, { onProgress, cancelled } = {}) {
  const parts = [];
  let failure = null;
  const zip = new Zip((error, chunk) => { if (error) failure = error; else parts.push(chunk); });
  const total = entries.reduce((sum, e) => sum + e.data.size, 0);
  let done = 0, lastReport = 0;
  const report = async bytes => { done += bytes; if (onProgress && done - lastReport > 2e6) { lastReport = done; await onProgress(done, total); } };
  for (const entry of entries) {
    const shrink = !ALREADY_SMALL.test(entry.name) && entry.data.size <= LARGEST_TO_SHRINK;
    const member = shrink ? new Shrunk(entry.name) : new ZipPassThrough(entry.name);
    const modified = entry.data.lastModified;
    if (modified) member.mtime = Math.max(modified, new Date(1980, 0, 2).getTime());
    zip.add(member);
    if (shrink) {
      if (cancelled?.()) return null;
      member.push(new Uint8Array(await entry.data.arrayBuffer()), true);
      await report(entry.data.size);
    } else {
      const reader = entry.data.stream().getReader();
      for (;;) {
        if (cancelled?.()) { await reader.cancel(); return null; }
        const { value, done: end } = await reader.read();
        if (end) break;
        member.push(value);
        await report(value.length);
      }
      member.push(new Uint8Array(0), true);
    }
    if (failure) throw failure;
  }
  zip.end();
  if (failure) throw failure;
  return new Blob(parts, { type: 'application/zip' });
}

export async function readZip(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return new Promise((res, rej) => unzip(bytes, (error, files) => error ? rej(error) : res(Object.entries(files).filter(([name]) => !name.endsWith('/')).map(([name, data]) => ({ name, data })))));
}
