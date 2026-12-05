// Working out what a file really is from its first bytes. No page access.
const at = (b, offset, text) => b.length >= offset + text.length && [...text].every((c, i) => b[offset + i] === c.charCodeAt(0));
const starts = (...bytes) => b => bytes.every((v, i) => b[i] === v);
const ftyp = pattern => b => at(b, 4, 'ftyp') && pattern.test(String.fromCharCode(...b.slice(8, 12)));

// [name, MIME type, usual extensions, test]
const SIGNATURES = [
  ['PNG picture', 'image/png', 'png', starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
  ['JPEG picture', 'image/jpeg', 'jpg jpeg jfif', starts(0xff, 0xd8, 0xff)],
  ['GIF picture', 'image/gif', 'gif', b => at(b, 0, 'GIF87a') || at(b, 0, 'GIF89a')],
  ['WebP picture', 'image/webp', 'webp', b => at(b, 0, 'RIFF') && at(b, 8, 'WEBP')],
  ['WAV sound', 'audio/wav', 'wav', b => at(b, 0, 'RIFF') && at(b, 8, 'WAVE')],
  ['AVI video', 'video/x-msvideo', 'avi', b => at(b, 0, 'RIFF') && at(b, 8, 'AVI ')],
  ['AVIF picture', 'image/avif', 'avif', ftyp(/avif|avis/)],
  ['HEIC picture', 'image/heic', 'heic heif', ftyp(/heic|heix|hevc|mif1|msf1/)],
  ['M4A sound', 'audio/mp4', 'm4a m4b', ftyp(/M4A |M4B /)],
  ['QuickTime video', 'video/quicktime', 'mov qt', ftyp(/qt {2}/)],
  ['MP4 video', 'video/mp4', 'mp4 m4v', ftyp(/./)],
  ['WebM or Matroska video', 'video/webm', 'webm mkv mka', starts(0x1a, 0x45, 0xdf, 0xa3)],
  ['Ogg sound or video', 'audio/ogg', 'ogg oga ogv opus', b => at(b, 0, 'OggS')],
  ['FLAC sound', 'audio/flac', 'flac', b => at(b, 0, 'fLaC')],
  ['MP3 sound', 'audio/mpeg', 'mp3', b => at(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)],
  ['AAC sound', 'audio/aac', 'aac', b => b[0] === 0xff && (b[1] & 0xf6) === 0xf0],
  ['MIDI music', 'audio/midi', 'mid midi', b => at(b, 0, 'MThd')],
  ['AIFF sound', 'audio/aiff', 'aif aiff', b => at(b, 0, 'FORM') && at(b, 8, 'AIFF')],
  ['PDF document', 'application/pdf', 'pdf ai', b => at(b, 0, '%PDF-')],
  ['Rich text document', 'application/rtf', 'rtf', b => at(b, 0, '{\\rtf')],
  ['Photoshop document', 'image/vnd.adobe.photoshop', 'psd', b => at(b, 0, '8BPS')],
  ['TIFF picture', 'image/tiff', 'tif tiff dng cr2 nef arw', b => at(b, 0, 'II*\0') || at(b, 0, 'MM\0*')],
  ['Icon file', 'image/x-icon', 'ico', starts(0, 0, 1, 0)],
  ['BMP picture', 'image/bmp', 'bmp', b => at(b, 0, 'BM') && b[6] === 0 && b[7] === 0],
  ['ZIP archive', 'application/zip', 'zip', b => at(b, 0, 'PK\x03\x04') || at(b, 0, 'PK\x05\x06')],
  ['Gzip archive', 'application/gzip', 'gz tgz', starts(0x1f, 0x8b)],
  ['7-Zip archive', 'application/x-7z-compressed', '7z', starts(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)],
  ['RAR archive', 'application/vnd.rar', 'rar', b => at(b, 0, 'Rar!\x1a\x07')],
  ['XZ archive', 'application/x-xz', 'xz txz', starts(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0)],
  ['Bzip2 archive', 'application/x-bzip2', 'bz2 tbz', b => at(b, 0, 'BZh')],
  ['TAR archive', 'application/x-tar', 'tar', b => at(b, 257, 'ustar')],
  ['SQLite database', 'application/vnd.sqlite3', 'sqlite db sqlite3', b => at(b, 0, 'SQLite format 3\0')],
  ['WOFF2 font', 'font/woff2', 'woff2', b => at(b, 0, 'wOF2')],
  ['WOFF font', 'font/woff', 'woff', b => at(b, 0, 'wOFF')],
  ['OpenType font', 'font/otf', 'otf', b => at(b, 0, 'OTTO')],
  ['TrueType font', 'font/ttf', 'ttf', starts(0, 1, 0, 0, 0)],
  ['WebAssembly module', 'application/wasm', 'wasm', b => at(b, 0, '\0asm')],
  ['Linux program', 'application/x-elf', 'elf so o bin', b => at(b, 0, '\x7fELF')],
  ['Mac program', 'application/x-mach-binary', 'dylib o bin', b => [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(new DataView(b.buffer, b.byteOffset, Math.min(4, b.length)).byteLength === 4 ? new DataView(b.buffer, b.byteOffset, 4).getUint32(0) : 0)],
  ['Windows program', 'application/vnd.microsoft.portable-executable', 'exe dll sys', b => at(b, 0, 'MZ')],
  ['Java class or Mac universal program', 'application/octet-stream', 'class', starts(0xca, 0xfe, 0xba, 0xbe)],
];
// Several kinds of document are ZIP archives with known names inside.
const ZIPPED = [
  ['word/', 'Word document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
  ['xl/', 'Excel workbook', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
  ['ppt/', 'PowerPoint presentation', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'],
  ['application/epub+zip', 'EPUB book', 'application/epub+zip', 'epub'],
  ['application/vnd.oasis.opendocument.text', 'OpenDocument text', 'application/vnd.oasis.opendocument.text', 'odt'],
  ['application/vnd.oasis.opendocument.spreadsheet', 'OpenDocument spreadsheet', 'application/vnd.oasis.opendocument.spreadsheet', 'ods'],
  ['AndroidManifest.xml', 'Android app', 'application/vnd.android.package-archive', 'apk'],
  ['META-INF/MANIFEST.MF', 'Java archive', 'application/java-archive', 'jar'],
];
const TEXTS = [
  [/^\s*<\?xml[\s\S]{0,500}<svg\b|^\s*<svg\b/i, 'SVG picture', 'image/svg+xml', 'svg'],
  [/^\s*(<!doctype html|<html)\b/i, 'HTML page', 'text/html', 'html htm'],
  [/^\s*<\?xml\b/i, 'XML document', 'application/xml', 'xml plist svg'],
  [/^BEGIN:VCARD/, 'Contact card', 'text/vcard', 'vcf vcard'],
  [/^BEGIN:VCALENDAR/, 'Calendar file', 'text/calendar', 'ics'],
  [/^-----BEGIN [A-Z ]+-----/, 'Key or certificate', 'application/x-pem-file', 'pem crt key cer csr'],
  [/^\s*[[{][\s\S]*[\]}]\s*$/, 'JSON data', 'application/json', 'json map ipynb webmanifest'],
  [/^#!/, 'Script', 'text/x-script', 'sh py js rb pl zsh bash'],
];

export const extensionOf = name => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
export function isText(bytes) {
  if (bytes.includes(0)) return false;
  // The sample may stop in the middle of a character, so the tail is given a little slack.
  for (let cut = 0; cut < 4; cut++) try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, bytes.length - cut)); return true; } catch {}
  return false;
}

export async function identify(file) {
  const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  const ext = extensionOf(file.name);
  const answer = (kind, mime, exts) => {
    const list = exts ? exts.split(' ') : [];
    return { kind, mime, expected: list, ext, match: !list.length ? 'Cannot tell' : !ext ? 'No extension' : list.includes(ext) ? 'Yes' : 'No' };
  };
  if (!head.length) return answer('Empty file', '', '');
  const found = SIGNATURES.find(([, , , test]) => test(head));
  if (found?.[1] === 'application/zip') {
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65536)).arrayBuffer());
    const names = new TextDecoder('latin1').decode(head) + new TextDecoder('latin1').decode(tail);
    const inner = ZIPPED.find(([mark]) => names.includes(mark));
    return inner ? answer(inner[1], inner[2], inner[3]) : answer(found[0], found[1], found[2]);
  }
  if (found) return answer(found[0], found[1], found[2]);
  if (isText(head)) {
    const text = new TextDecoder().decode(head);
    const t = TEXTS.find(([pattern, name]) => (name !== 'JSON data' || file.size <= head.length) && pattern.test(text));
    if (t) return answer(t[1], t[2], t[3]);
    return { kind: 'Plain text', mime: 'text/plain', expected: [], ext, match: 'Yes' };
  }
  return answer('Unknown kind of data', 'application/octet-stream', '');
}

export function hexDump(bytes, base = 0, width = 16) {
  const rows = [];
  for (let i = 0; i < bytes.length; i += width) {
    const part = bytes.subarray(i, i + width);
    const hex = [...part].map(b => b.toString(16).padStart(2, '0'));
    const cells = Array.from({ length: width }, (_, n) => hex[n] ?? '  ');
    const grouped = cells.reduce((s, c, n) => s + (n && n % 8 === 0 ? '  ' : n ? ' ' : '') + c, '');
    rows.push(`${(base + i).toString(16).padStart(8, '0')}  ${grouped}  |${[...part].map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : '.').join('')}|`);
  }
  return rows.join('\n');
}

// First place `needle` appears at or after `from`, read in pieces so big files stay manageable.
export async function findBytes(file, needle, from = 0) {
  const STEP = 4 * 1024 * 1024;
  for (let start = from; start < file.size; start += STEP) {
    const b = new Uint8Array(await file.slice(start, start + STEP + needle.length - 1).arrayBuffer());
    for (let i = b.indexOf(needle[0]); i >= 0 && i <= b.length - needle.length; i = b.indexOf(needle[0], i + 1))
      if (needle.every((v, k) => b[i + k] === v)) return start + i;
  }
  return -1;
}

export const digest = async (file, algorithm = 'SHA-256') => [...new Uint8Array(await crypto.subtle.digest(algorithm, await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
