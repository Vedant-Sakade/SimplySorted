// Calculators and everyday: QR codes, barcodes and picking things at random.
import { tool, area, line, num, range, sel, check, color, whole, lines, plural, pick, shuffle, randomBelow, randomBytes } from './f.js';
import { lib } from './lib.js';
import { el, dropZone } from '../ui.js';

const util = (id, icon, name, desc, more) => tool(id, 'utilities', icon, name, desc, more);
const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* QR codes */
export async function qrMatrix(text, level = 'M') {
  const qrcode = await lib('qr');
  qrcode.stringToBytes = s => [...new TextEncoder().encode(s)];
  const q = qrcode(0, level);
  q.addData(text, 'Byte');
  try { q.make(); } catch { throw new Error('That is too much for one QR code. Shorten it or lower the error correction.'); }
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x)));
}
const qrSvg = (matrix, { dark = '#000000', light = '#ffffff', margin = 4, size = 640, dots = false }) => {
  const n = matrix.length + margin * 2;
  let d = '';
  // The three corner squares stay solid: scanners find the code by them.
  const corner = (x, y) => (y < 7 && (x < 7 || x >= matrix.length - 7)) || (y >= matrix.length - 7 && x < 7);
  matrix.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x]) {
    if (dots && !corner(x, y)) { d += `M${x + margin + .3} ${y + margin}h.4a.3.3 0 0 1 .3.3v.4a.3.3 0 0 1-.3.3h-.4a.3.3 0 0 1-.3-.3v-.4a.3.3 0 0 1 .3-.3z`; continue; }
    let w = 1; while (row[x + w] && !(dots && !corner(x + w, y))) w++; d += `M${x + margin} ${y + margin}h${w}v1h-${w}z`; x += w - 1;
  } });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${n} ${n}" shape-rendering="${dots ? 'geometricPrecision' : 'crispEdges'}"><rect width="${n}" height="${n}" fill="${light}"/><path fill="${dark}" d="${d}"/></svg>`;
};
const brightness = hex => { const n = parseInt(hex.slice(1), 16); return (.2126 * (n >> 16) + .7152 * ((n >> 8) & 255) + .0722 * (n & 255)) / 255; };
const LOOK = [sel('level', 'Error correction', [['L', 'Low'], ['M', 'Medium'], ['Q', 'High'], ['H', 'Highest']], 'M'), range('size', 'Size, pixels', 640, 64, 4000, 16), range('margin', 'Quiet border, squares', 4, 0, 20), color('dark', 'Squares', '#000000'), color('light', 'Background', '#ffffff'), check('dots', 'Rounded dots', false)];
const picture = async (text, v, name, extra = {}) => {
  const size = whole(v.size, 'the size', 64, 4000), margin = whole(v.margin, 'the border', 0, 20);
  const svg = qrSvg(await qrMatrix(text, v.level), { dark: v.dark, light: v.light, margin, size, dots: v.dots });
  const warn = brightness(v.light) - brightness(v.dark) < .4 ? 'Many scanners need dark squares on a clearly lighter background. Test this one before you print it.' : margin < 2 ? 'A border this thin can stop some scanners.' : undefined;
  return { svg, svgName: `${name}.svg`, png: `${name}.png`, note: warn, ...extra };
};
const wifiEscape = s => s.replace(/([\\;,:"])/g, '\\$1');
export const wifiText = v => {
  if (!v.ssid) throw new Error('Enter the network name.');
  if (v.type !== 'nopass' && !v.password) throw new Error('Enter the password, or choose an open network.');
  return `WIFI:T:${v.type};S:${wifiEscape(v.ssid)};${v.type === 'nopass' ? '' : `P:${wifiEscape(v.password)};`}${v.hidden ? 'H:true;' : ''};`;
};
const cardEscape = s => s.trim().replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
export const vcard = v => {
  const first = v.first.trim(), last = v.last.trim(), full = [first, last].filter(Boolean).join(' ');
  if (!full && !v.org.trim()) throw new Error('Enter a name or a company.');
  const out = ['BEGIN:VCARD', 'VERSION:3.0', `N:${cardEscape(last)};${cardEscape(first)};;;`, `FN:${cardEscape(full || v.org)}`];
  for (const [value, key] of [[v.org, 'ORG'], [v.title, 'TITLE'], [v.phone, 'TEL;TYPE=CELL'], [v.email, 'EMAIL'], [v.url, 'URL']]) if (value.trim()) out.push(`${key}:${cardEscape(value)}`);
  if (v.address.trim()) out.push(`ADR:;;${cardEscape(v.address)};;;;`);
  return [...out, 'END:VCARD'].join('\r\n');
};

/* QR reading */
export async function readQr(imageData) {
  const jsqr = await lib('jsqr');
  return jsqr(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}
const pixels = (source, width, height, limit) => {
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = el('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return g.getImageData(0, 0, canvas.width, canvas.height);
};
function scanner(root) {
  const out = el('div', { class: 'result field', 'aria-live': 'polite' }, el('p', { class: 'hint' }, 'Add a picture of a QR code, or use the camera.'));
  const status = el('p', { class: 'status', role: 'status' });
  const video = el('video', { class: 'preview', playsinline: true, muted: true, hidden: true });
  let stream = null;
  const found = (name, text) => {
    let link = null;
    try { const u = new URL(text); if (u.protocol === 'https:' || u.protocol === 'http:') link = el('a', { class: 'button button-small', href: u.href, target: '_blank', rel: 'noopener noreferrer' }, `Open ${u.host}`); } catch {}
    const box = el('textarea', { class: 'input mono short', readonly: true, rows: 3, 'data-output': true, 'aria-label': `Contents of ${name}` });
    box.value = text ?? '';
    return el('div', { class: 'field' }, el('b', {}, name), text === null ? el('p', { class: 'hint' }, 'No QR code could be read in this picture.') : box,
      text === null ? null : el('div', { class: 'row' }, el('button', { class: 'button button-small', type: 'button', onclick: async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch {} } }, 'Copy'), link));
  };
  const zone = dropZone(root, { title: 'Drop pictures of QR codes', multiple: true, accept: 'image/*', onFiles: async files => {
    stop(); const results = [];
    for (const file of files.slice(0, 40)) {
      try {
        const bitmap = await createImageBitmap(file);
        let text = null;
        for (const limit of [1200, 2400, 600]) { text = await readQr(pixels(bitmap, bitmap.width, bitmap.height, limit)); if (text !== null) break; }
        bitmap.close(); results.push(found(file.name, text));
      } catch { results.push(el('p', { class: 'status', 'data-error': true }, `${file.name} could not be opened as a picture.`)); }
      out.replaceChildren(...results);
    }
  } });
  function stop() { stream?.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; camera.textContent = 'Use camera'; }
  const camera = el('button', { class: 'button', type: 'button', onclick: async () => {
    if (stream) return stop();
    status.textContent = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream; video.hidden = false; await video.play(); camera.textContent = 'Stop camera';
      const look = async () => {
        if (!stream) return;
        const text = video.videoWidth ? await readQr(pixels(video, video.videoWidth, video.videoHeight, 900)) : null;
        if (text !== null) { stop(); out.replaceChildren(found('From the camera', text)); return; }
        setTimeout(look, 250);
      };
      look();
    } catch { stop(); status.textContent = 'The camera could not be started. Check that this page is allowed to use it.'; status.dataset.error = ''; }
  } }, 'Use camera');
  addEventListener('pagehide', stop);
  root.append(el('div', { class: 'work' }, el('section', { class: 'box' }, zone, el('div', { class: 'row' }, camera), status, video), el('section', { class: 'box' }, el('h2', {}, 'Result'), out, el('p', { class: 'hint' }, 'Pictures and camera frames are read on this device. Check a link before you open it.'))));
}

/* barcodes */
export const CODE128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232 2331112').split(' ');
export const CODE39 = Object.fromEntries('0:nnnwwnwnn 1:wnnwnnnnw 2:nnwwnnnnw 3:wnwwnnnnn 4:nnnwwnnnw 5:wnnwwnnnn 6:nnwwwnnnn 7:nnnwnnwnw 8:wnnwnnwnn 9:nnwwnnwnn A:wnnnnwnnw B:nnwnnwnnw C:wnwnnwnnn D:nnnnwwnnw E:wnnnwwnnn F:nnwnwwnnn G:nnnnnwwnw H:wnnnnwwnn I:nnwnnwwnn J:nnnnwwwnn K:wnnnnnnww L:nnwnnnnww M:wnwnnnnwn N:nnnnwnnww O:wnnnwnnwn P:nnwnwnnwn Q:nnnnnnwww R:wnnnnnwwn S:nnwnnnwwn T:nnnnwnwwn U:wwnnnnnnw V:nwwnnnnnw W:wwwnnnnnn X:nwnnwnnnw Y:wwnnwnnnn Z:nwwnwnnnn -:nwnnnnwnw .:wwnnnnwnn _:nwwnnnwnn $:nwnwnwnnn /:nwnwnnnwn +:nwnnnwnwn %:nnnwnwnwn *:nwnnwnwnn'.split(' ').map(p => [p[0] === '_' ? ' ' : p[0], p.slice(2)]));
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map(c => [...c].map(b => b === '1' ? '0' : '1').join(''));
const G = R.map(c => [...c].reverse().join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const widths = list => [...list].map((w, i) => (i % 2 ? '0' : '1').repeat(Number(w))).join('');
export const checkDigit = digits => (10 - [...digits].reverse().reduce((a, d, i) => a + Number(d) * (i % 2 ? 1 : 3), 0) % 10) % 10;
const complete = (value, length, name) => {
  const s = value.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(s) || (s.length !== length - 1 && s.length !== length)) throw new Error(`${name} needs ${length - 1} digits, or ${length} with the check digit.`);
  const want = checkDigit(s.slice(0, length - 1));
  if (s.length === length && Number(s.at(-1)) !== want) throw new Error(`The last digit should be ${want}, not ${s.at(-1)}.`);
  return s.slice(0, length - 1) + want;
};
export const code128 = value => {
  if (!value) throw new Error('Enter something to encode.');
  if (!/^[\x20-\x7e]+$/.test(value)) throw new Error('Code 128 here takes ordinary letters, digits and punctuation only.');
  if (value.length > 80) throw new Error('Keep it to 80 characters so it stays scannable.');
  const codes = [];
  // Long runs of digits use set C, which packs two into one symbol.
  let set = /^\d{4}/.test(value) || /^(\d\d)+$/.test(value) ? 'C' : 'B';
  codes.push(set === 'C' ? 105 : 104);
  for (let i = 0; i < value.length;) {
    const digits = value.slice(i).match(/^\d*/)[0].length;
    if (set === 'C') {
      if (digits >= 2) { codes.push(Number(value.slice(i, i + 2))); i += 2; }
      else { codes.push(100); set = 'B'; }
    } else if (digits >= 6 || (digits >= 4 && i + digits === value.length)) {
      if (digits % 2) { codes.push(value.charCodeAt(i) - 32); i++; }
      codes.push(99); set = 'C';
    } else { codes.push(value.charCodeAt(i) - 32); i++; }
  }
  const sum = codes.reduce((a, c, i) => a + c * (i || 1), 0) % 103;
  return { codes: [...codes, sum, 106], bits: [...codes, sum, 106].map(c => widths(CODE128[c])).join(''), text: value };
};
export const code39 = value => {
  const s = value.toUpperCase();
  if (!s || [...s].some(c => c === '*' || !CODE39[c])) throw new Error('Code 39 takes A to Z, digits, space and - . $ / + % only.');
  if (s.length > 40) throw new Error('Keep it to 40 characters so it stays scannable.');
  const bits = [...`*${s}*`].map(c => [...CODE39[c]].map((w, i) => (i % 2 ? '0' : '1').repeat(w === 'w' ? 3 : 1)).join('')).join('0');
  return { bits, text: s };
};
export const ean13 = value => {
  const s = complete(value, 13, 'EAN-13'), parity = PARITY[+s[0]];
  const bits = `101${[...s.slice(1, 7)].map((d, i) => (parity[i] === 'L' ? L : G)[+d]).join('')}01010${[...s.slice(7)].map(d => R[+d]).join('')}101`;
  return { bits, text: s };
};
export const upca = value => { const s = complete(value, 12, 'UPC-A'); return { bits: ean13(`0${s}`).bits, text: s }; };
export const ean8 = value => { const s = complete(value, 8, 'EAN-8'); return { bits: `101${[...s.slice(0, 4)].map(d => L[+d]).join('')}01010${[...s.slice(4)].map(d => R[+d]).join('')}101`, text: s }; };
const KINDS = { code128: ['Code 128', code128], code39: ['Code 39', code39], ean13: ['EAN-13', ean13], ean8: ['EAN-8', ean8], upca: ['UPC-A', upca] };
export const barSvg = ({ bits, text }, { bar = 2, height = 100, label = true, dark = '#000', light = '#fff' }) => {
  const quiet = 11 * bar, width = bits.length * bar + quiet * 2, total = height + (label ? 28 : 0) + 20;
  let d = '';
  for (const m of bits.matchAll(/1+/g)) d += `M${quiet + m.index * bar} 10h${m[0].length * bar}v${height}h-${m[0].length * bar}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${total}" viewBox="0 0 ${width} ${total}"><rect width="${width}" height="${total}" fill="${light}"/><path fill="${dark}" shape-rendering="crispEdges" d="${d}"/>${label ? `<text x="${width / 2}" y="${height + 32}" text-anchor="middle" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="18" letter-spacing="2" fill="${dark}">${xml(text)}</text>` : ''}</svg>`;
};
const SHAPE = [range('bar', 'Bar width, pixels', 3, 1, 10), range('height', 'Height, pixels', 120, 20, 600, 10), color('dark', 'Bars', '#000000'), color('light', 'Background', '#ffffff'), check('label', 'Show the text', true)];
const bars = (kind, v) => {
  const made = KINDS[kind][1](v.value.trim());
  const note = brightness(v.light) - brightness(v.dark) < .4 ? 'Scanners need dark bars on a clearly lighter background. Test this one before you print it.' : undefined;
  return { note, svg: barSvg(made, { bar: whole(v.bar, 'the bar width', 1, 10), height: whole(v.height, 'the height', 20, 600), label: v.label, dark: v.dark, light: v.light }), svgName: `${kind}.svg`, png: `${kind}.png`, rows: [['Encoded', made.text]] };
};
const barTool = (id, name, desc, kind, sample) => util(id, 'barcode', name, desc, { fields: [line('value', 'Digits', sample, { wide: true, mono: true }), ...SHAPE], run: v => ({ ...bars(kind, v), after: 'Printing a code does not register the number. Shops expect numbers issued to you by GS1.' }) });

/* random things */
const FIRST = 'Aarav Ada Amara Ana Arjun Asha Ben Bianca Carlos Chen Chloe Daniel Dina Elena Eli Farah Felix Grace Hana Hugo Imani Ines Isaac Ivan Jada Jonas Kai Kavya Lena Leo Lina Lucas Maya Meera Mina Nadia Nikhil Noah Nora Omar Priya Rafael Ravi Rhea Rosa Sam Sana Sofia Tariq Tessa Theo Uma Victor Wei Yara Yusuf Zara Zoe'.split(' ');
const LAST = 'Ahmed Bakker Banerjee Brown Castro Chen Costa Dubois Evans Fernandes Fischer Garcia Haddad Ito Iyer Jensen Joshi Khan Kim Kowalski Larsen Lopez Mensah Meyer Moreno Murphy Nakamura Nair Novak Okafor Olsen Patel Pereira Rao Reyes Rossi Sato Shah Silva Singh Smith Suzuki Tanaka Torres Verma Wang Weber Wilson Yilmaz Zhang'.split(' ');
const ADJ = 'Amber Brave Bright Calm Clever Coral Crimson Daring Eager Fern Gentle Golden Hidden Indigo Jolly Keen Lively Lucky Mellow Misty Noble Olive Quiet Rapid Rustic Silver Steady Sunny Swift Velvet'.split(' ');
const ANIMAL = 'Badgers Bears Cranes Dolphins Eagles Falcons Foxes Geckos Herons Ibises Jaguars Koalas Lynxes Magpies Otters Owls Pandas Penguins Ravens Rhinos Seals Sparrows Stags Swifts Tigers Turtles Walruses Whales Wolves Wrens'.split(' ');
const NAMES = { full: () => `${pick(FIRST)} ${pick(LAST)}`, first: () => pick(FIRST), last: () => pick(LAST), team: () => `${pick(ADJ)} ${pick(ANIMAL)}`, user: () => `${pick(ADJ)}${pick(ANIMAL).replace(/s$/, '')}${randomBelow(90) + 10}`.toLowerCase() };
const hex = () => `#${[...randomBytes(3)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
export const hsl = h => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const hue = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round(hue * 60)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
};

export default [
  util('qr-generator', 'qr-code', 'QR code generator', 'Make a QR code from a link or any text.', {
    fields: [area('text', 'Link or text', 'https://example.com', { rows: 4 }), ...LOOK], resultTitle: 'QR code',
    run: v => { if (!v.text) throw new Error('Type a link or some text.'); return picture(v.text, v, 'qr-code'); },
  }),
  util('wifi-qr', 'wifi', 'Wi-Fi QR code', 'Let guests join your network by pointing a camera.', {
    fields: [line('ssid', 'Network name', 'Home network'), line('password', 'Password', 'change-this-password'), sel('type', 'Security', [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'Open (no password)']]), check('hidden', 'Hidden network'), ...LOOK], resultTitle: 'QR code',
    run: v => picture(wifiText(v), v, 'wifi-qr', { after: 'Anyone who scans this gets the password. Share it with care.' }),
  }),
  util('vcard-qr', 'contact', 'Contact card QR code', 'Put your contact details into a scannable card.', {
    fields: [line('first', 'First name', 'Asha'), line('last', 'Last name', 'Rao'), line('org', 'Company', 'Example Studio'), line('title', 'Job title', 'Designer'), line('phone', 'Phone', '+1 555 0100'), line('email', 'Email', 'asha@example.com'), line('url', 'Website', 'https://example.com'), line('address', 'Address', ''), ...LOOK], resultTitle: 'QR code',
    run: v => { const card = vcard(v); return picture(card, v, 'contact-qr', { text: card, name: 'contact.vcf', mime: 'text/vcard', short: false }); },
  }),
  util('qr-scanner', 'scan-qr-code', 'QR code scanner', 'Read QR codes from pictures or your camera.', { mount: scanner, accept: 'image/*' }),
  util('barcode-generator', 'barcode', 'Barcode generator', 'Code 128, Code 39, EAN and UPC barcodes.', {
    fields: [line('value', 'Value', 'SORTED-2026', { wide: true, mono: true }), sel('kind', 'Type', Object.entries(KINDS).map(([k, [n]]) => [k, n])), ...SHAPE], resultTitle: 'Barcode',
    run: v => bars(v.kind, v),
  }),
  barTool('ean-barcode', 'EAN-13 barcode', 'The 13-digit barcode used on retail goods.', 'ean13', '400638133393'),
  barTool('upc-barcode', 'UPC-A barcode', 'The 12-digit barcode used in North American shops.', 'upca', '03600029145'),

  util('random-number', 'dices', 'Random number generator', 'Draw numbers in any range, with or without repeats.', {
    fields: [num('min', 'Lowest', 1), num('max', 'Highest', 100), num('count', 'How many', 6), check('unique', 'No repeats', true), check('sort', 'Sort them')], button: 'Draw again',
    run: v => {
      const min = whole(v.min, 'the lowest', -1e9, 1e9), max = whole(v.max, 'the highest', -1e9, 1e9), count = whole(v.count, 'how many', 1, 10000), span = max - min + 1;
      if (span < 1) throw new Error('The highest number has to be at least the lowest.');
      if (v.unique && count > span) throw new Error(`Only ${plural(span, 'different number')} fit in that range.`);
      let out;
      if (!v.unique) out = Array.from({ length: count }, () => min + randomBelow(span));
      else if (count > span / 2) out = shuffle(Array.from({ length: span }, (_, i) => min + i)).slice(0, count);
      else { const seen = new Set(); while (seen.size < count) seen.add(min + randomBelow(span)); out = [...seen]; }
      if (v.sort) out.sort((a, b) => a - b);
      return { text: out.join(', '), short: out.length < 40 };
    },
  }),
  util('random-color', 'palette', 'Random colour generator', 'Fresh colours with their codes, ready to copy.', {
    fields: [num('count', 'How many', 6)], button: 'New colours',
    run: v => { const list = Array.from({ length: whole(v.count, 'how many', 1, 60) }, hex); return { swatches: list, text: list.map(h => `${h}  ${hsl(h)}`).join('\n'), name: 'colours.txt' }; },
  }),
  util('random-name', 'user-round', 'Random name generator', 'Made-up people, team names and usernames.', {
    fields: [sel('kind', 'Kind', [['full', 'Full names'], ['first', 'First names'], ['last', 'Last names'], ['team', 'Team names'], ['user', 'Usernames']]), num('count', 'How many', 10)], button: 'New names',
    run: v => ({ text: Array.from({ length: whole(v.count, 'how many', 1, 500) }, NAMES[v.kind]).join('\n'), name: 'names.txt', after: 'Mixed at random from common names. Any match with a real person is chance.' }),
    prose: true,
  }),
  util('random-picker', 'party-popper', 'Random picker', 'Draw winners or choose from a list fairly.', {
    fields: [area('text', 'One choice per line', 'Tea\nCoffee\nJuice\nWater', { rows: 8 }), num('count', 'How many to pick', 1), check('unique', 'Each choice only once', true)], button: 'Pick again',
    run: v => {
      const list = lines(v.text).map(s => s.trim()).filter(Boolean), count = whole(v.count, 'how many', 1, 1000);
      if (!list.length) throw new Error('Add some choices.');
      if (v.unique && count > list.length) throw new Error(`There are only ${plural(list.length, 'choice')}.`);
      const out = v.unique ? shuffle(list).slice(0, count) : Array.from({ length: count }, () => pick(list));
      return { headline: count === 1 ? [out[0], `picked from ${list.length}`] : undefined, text: count === 1 ? undefined : out.map((x, i) => `${i + 1}. ${x}`).join('\n') };
    },
  }),
  util('dice-roller', 'dice-5', 'Dice roller and coin flip', 'Roll any dice, or toss coins.', {
    fields: [sel('sides', 'Roll', [['6', 'Six-sided dice'], ['2', 'Coins'], ['4', 'd4'], ['8', 'd8'], ['10', 'd10'], ['12', 'd12'], ['20', 'd20'], ['100', 'd100']]), num('count', 'How many', 2), num('add', 'Add to the total', 0)], button: 'Roll',
    run: v => {
      const sides = Number(v.sides), count = whole(v.count, 'how many', 1, 500), add = whole(v.add, 'the bonus', -10000, 10000);
      const rolls = Array.from({ length: count }, () => randomBelow(sides) + 1);
      if (sides === 2) { const heads = rolls.filter(r => r === 1).length; return { headline: count === 1 ? [heads ? 'Heads' : 'Tails', 'one toss'] : [`${heads} heads, ${count - heads} tails`, `${count} tosses`], text: count === 1 ? undefined : rolls.map(r => r === 1 ? 'H' : 'T').join(' '), short: true }; }
      const total = rolls.reduce((a, b) => a + b, 0) + add;
      return { headline: [String(total), count > 1 || add ? 'total' : `on a d${sides}`], rows: count > 1 ? [['Highest', Math.max(...rolls)], ['Lowest', Math.min(...rolls)]] : undefined, text: count > 1 ? rolls.join(' ') : undefined, short: true };
    },
  }),
];
