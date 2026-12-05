// File types, matching the folders the Simply Sorted app used.
export const CATEGORIES = {
  Images: 'jpg jpeg png gif heic heif webp tiff tif bmp svg raw cr2 nef arw dng ico avif',
  Videos: 'mp4 mov m4v avi mkv webm wmv flv mpg mpeg 3gp',
  Audio: 'mp3 wav aac m4a flac aiff aif ogg opus wma mid midi',
  Documents: 'pdf doc docx txt rtf pages md odt tex',
  Spreadsheets: 'xls xlsx csv tsv numbers ods',
  Presentations: 'ppt pptx key odp',
  Design: 'psd ai indd fig sketch xd afdesign afphoto eps blend cdr',
  Ebooks: 'epub mobi azw azw3',
  Archives: 'zip rar 7z tar gz tgz bz2 xz iso',
  Installers: 'dmg pkg mpkg exe msi apk deb rpm appimage',
  Code: 'swift py js mjs ts jsx tsx html css json xml yml yaml sh c h cpp java kt go rs rb php sql ipynb',
  Fonts: 'ttf otf woff woff2 ttc',
};
const byExt = new Map(Object.entries(CATEGORIES).flatMap(([cat, list]) => list.split(' ').map(e => [e, cat])));
export const PARTIAL = new Set(['crdownload', 'download', 'part', 'partial', 'tmp', 'opdownload', 'aria2']);

export const extension = name => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };

// Looks inside a file when its name gives no clue.
export async function sniff(file) {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (b.length < 4) return null;
  const text = (at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (text(0, '%PDF')) return 'Documents';
  if (text(0, 'PK\x03\x04') || (b[0] === 0x1f && b[1] === 0x8b) || text(0, 'Rar!') || (text(0, '7z') && b[2] === 0xbc)) return 'Archives';
  if ((b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || text(1, 'PNG') || text(0, 'GIF8') || (text(0, 'II*\0')) || text(0, 'MM\0*')) return 'Images';
  if (text(0, 'RIFF')) return text(8, 'WEBP') ? 'Images' : text(8, 'WAVE') ? 'Audio' : text(8, 'AVI ') ? 'Videos' : null;
  if (text(4, 'ftyp')) { const brand = String.fromCharCode(...b.slice(8, 12)); return /heic|heix|mif1|avif/.test(brand) ? 'Images' : /M4A |M4B /.test(brand) ? 'Audio' : 'Videos'; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'Videos';
  if (text(0, 'ID3') || text(0, 'OggS') || text(0, 'fLaC') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'Audio';
  return null;
}

export const categoryOf = async file => byExt.get(extension(file.name)) ?? (await sniff(file)) ?? 'Other';
