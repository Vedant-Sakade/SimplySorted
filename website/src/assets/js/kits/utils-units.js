// Calculators and everyday: units, sizes and ways of writing numbers.
import { tool, line, num, sel, check, need, positive, whole, fmt } from './f.js';

const util = (id, icon, name, desc, more) => tool(id, 'utilities', icon, name, desc, more);

// Large and tiny values keep their meaning: six figures past a thousand, eight below one.
export const exact = n => {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a !== 0 && (a >= 1e15 || a < 1e-9)) return n.toExponential(6);
  return Number(n.toPrecision(10)).toLocaleString('en-US', { maximumFractionDigits: 10 });
};

// Each unit is [symbol, name, size in the base unit of its group].
export const UNITS = {
  length: [['mm', 'millimetres', .001], ['cm', 'centimetres', .01], ['m', 'metres', 1], ['km', 'kilometres', 1000], ['in', 'inches', .0254], ['ft', 'feet', .3048], ['yd', 'yards', .9144], ['mi', 'miles', 1609.344], ['nmi', 'nautical miles', 1852], ['µm', 'micrometres', 1e-6]],
  weight: [['mg', 'milligrams', 1e-6], ['g', 'grams', .001], ['kg', 'kilograms', 1], ['t', 'tonnes', 1000], ['oz', 'ounces', .028349523125], ['lb', 'pounds', .45359237], ['st', 'stone', 6.35029318], ['ct', 'carats', .0002], ['tola', 'tola', .0116638038]],
  speed: [['m/s', 'metres a second', 1], ['km/h', 'kilometres an hour', 1 / 3.6], ['mph', 'miles an hour', .44704], ['ft/s', 'feet a second', .3048], ['kn', 'knots', 1852 / 3600], ['Mach', 'speed of sound at sea level', 340.29]],
  area: [['mm²', 'square millimetres', 1e-6], ['cm²', 'square centimetres', 1e-4], ['m²', 'square metres', 1], ['ha', 'hectares', 1e4], ['km²', 'square kilometres', 1e6], ['in²', 'square inches', .00064516], ['ft²', 'square feet', .09290304], ['yd²', 'square yards', .83612736], ['ac', 'acres', 4046.8564224], ['mi²', 'square miles', 2589988.110336]],
  volume: [['mL', 'millilitres', .001], ['L', 'litres', 1], ['m³', 'cubic metres', 1000], ['tsp', 'US teaspoons', .00492892159375], ['tbsp', 'US tablespoons', .01478676478125], ['fl oz', 'US fluid ounces', .0295735295625], ['cup', 'US cups', .2365882365], ['pt', 'US pints', .473176473], ['qt', 'US quarts', .946352946], ['gal', 'US gallons', 3.785411784], ['imp gal', 'imperial gallons', 4.54609], ['imp pt', 'imperial pints', .56826125], ['in³', 'cubic inches', .016387064], ['ft³', 'cubic feet', 28.316846592]],
  time: [['ms', 'milliseconds', .001], ['s', 'seconds', 1], ['min', 'minutes', 60], ['h', 'hours', 3600], ['d', 'days', 86400], ['wk', 'weeks', 604800], ['yr', 'years of 365.25 days', 31557600]],
  data: [['bit', 'bits', .125], ['B', 'bytes', 1], ['kB', 'kilobytes (1000)', 1e3], ['MB', 'megabytes', 1e6], ['GB', 'gigabytes', 1e9], ['TB', 'terabytes', 1e12], ['KiB', 'kibibytes (1024)', 1024], ['MiB', 'mebibytes', 1048576], ['GiB', 'gibibytes', 1073741824], ['TiB', 'tebibytes', 1099511627776], ['kbit', 'kilobits', 125], ['Mbit', 'megabits', 125000], ['Gbit', 'gigabits', 125000000]],
  energy: [['J', 'joules', 1], ['kJ', 'kilojoules', 1000], ['cal', 'calories', 4.184], ['kcal', 'kilocalories', 4184], ['Wh', 'watt hours', 3600], ['kWh', 'kilowatt hours', 3.6e6], ['BTU', 'British thermal units', 1055.05585262]],
  pressure: [['Pa', 'pascals', 1], ['kPa', 'kilopascals', 1000], ['bar', 'bar', 1e5], ['psi', 'pounds per square inch', 6894.757293168], ['atm', 'atmospheres', 101325], ['mmHg', 'millimetres of mercury', 133.322387415]],
};

export const convert = (group, value, from) => {
  const unit = UNITS[group].find(u => u[0] === from);
  return UNITS[group].map(([symbol, name, size]) => ({ symbol, name, value: value * unit[2] / size }));
};
const answer = (group, value, from, to) => {
  need(value, 'the amount');
  const all = convert(group, value, from), main = all.find(u => u.symbol === to);
  return { headline: [`${exact(main.value)} ${to}`, `${exact(value)} ${from}`], table: { head: ['Unit', 'Name', 'Amount'], rows: all.map(u => [u.symbol, u.name, exact(u.value)]), name: `${group}.csv` } };
};
const converter = (id, icon, name, desc, group, from, to, value = 1) => {
  const choices = UNITS[group].map(u => [u[0], `${u[1]} (${u[0]})`]);
  return util(id, icon, name, desc, { fields: [num('value', 'Amount', value), sel('from', 'From', choices, from), sel('to', 'To', choices, to)], run: v => answer(group, v.value, v.from, v.to) });
};

const GROUPS = Object.keys(UNITS);
const ALL = GROUPS.flatMap(g => UNITS[g].map(u => [`${g}:${u[0]}`, `${g[0].toUpperCase()}${g.slice(1)}: ${u[1]} (${u[0]})`]));

/* temperature */
const TEMPS = { C: ['Celsius', c => c, c => c], F: ['Fahrenheit', f => (f - 32) / 1.8, c => c * 1.8 + 32], K: ['Kelvin', k => k - 273.15, c => c + 273.15], R: ['Rankine', r => (r - 491.67) / 1.8, c => c * 1.8 + 491.67] };
const degree = u => u === 'K' ? 'K' : `°${u}`;

/* ratios of whole numbers */
export const gcd = (a, b) => { a = a < 0 ? -a : a; b = b < 0 ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const ratio = (w, h) => {
  let scale = 1;
  while (scale < 1e6 && (!Number.isInteger(Math.round(w * scale * 1e6) / 1e6) || !Number.isInteger(Math.round(h * scale * 1e6) / 1e6))) scale *= 10;
  const a = Math.round(w * scale), b = Math.round(h * scale), g = gcd(a, b) || 1;
  return [a / g, b / g];
};
const NAMED = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [5, 3], [16, 9], [1.85, 1], [2, 1], [21, 9], [2.39, 1], [32, 9], [4, 5], [3, 4], [2, 3], [9, 16]];
const nearest = r => NAMED.map(([a, b]) => ({ a, b, off: Math.abs(a / b - r) / r })).sort((x, y) => x.off - y.off)[0];

/* number bases, any length */
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const readBase = (text, base) => {
  let s = text.trim().toLowerCase().replace(/[\s_,]/g, ''), sign = 1n;
  if (/^[+-]/.test(s)) { if (s[0] === '-') sign = -1n; s = s.slice(1); }
  if (base === 16) s = s.replace(/^0x/, ''); if (base === 2) s = s.replace(/^0b/, ''); if (base === 8) s = s.replace(/^0o/, '');
  if (!s) throw new Error('Enter a number.');
  if (s.length > 2000) throw new Error('That number is longer than 2000 digits.');
  let n = 0n;
  for (const c of s) { const d = DIGITS.indexOf(c); if (d < 0 || d >= base) throw new Error(`“${c}” is not a digit in base ${base}.`); n = n * BigInt(base) + BigInt(d); }
  return n * sign;
};

/* Roman numerals */
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export const toRoman = n => { let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; };
export const fromRoman = text => {
  const s = text.trim().toUpperCase();
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || !s) throw new Error('That is not a Roman numeral from I to MMMCMXCIX.');
  let n = 0, at = 0;
  for (const [v, r] of ROMAN) while (s.startsWith(r, at)) { n += v; at += r.length; }
  return n;
};

/* numbers in words */
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ' ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion'];
const hundreds = n => {
  const out = [];
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'hundred'); n %= 100; }
  if (n >= 20) out.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
  else if (n) out.push(ONES[n]);
  return out.join(' ');
};
export const inWords = n => {
  n = BigInt(n);
  if (n === 0n) return 'zero';
  if (n < 0n) return `minus ${inWords(-n)}`;
  const out = [];
  for (let i = 0; n > 0n; i++, n /= 1000n) {
    if (i >= SCALES.length) throw new Error('That number is too large to name.');
    const part = Number(n % 1000n);
    if (part) out.unshift(`${hundreds(part)} ${SCALES[i]}`.trim());
  }
  return out.join(' ');
};
// Lakh and crore, used in South Asia.
export const inWordsIndian = n => {
  n = BigInt(n);
  if (n < 0n) return `minus ${inWordsIndian(-n)}`;
  if (n < 1000n) return n ? hundreds(Number(n)) : 'zero';
  const out = [];
  const crore = n / 10000000n; n %= 10000000n;
  const lakh = n / 100000n; n %= 100000n;
  const thousand = n / 1000n; n %= 1000n;
  if (crore) out.push(`${inWordsIndian(crore)} crore`);
  if (lakh) out.push(`${hundreds(Number(lakh))} lakh`);
  if (thousand) out.push(`${hundreds(Number(thousand))} thousand`);
  if (n) out.push(hundreds(Number(n)));
  return out.join(' ');
};
const readDecimal = text => {
  const s = text.trim().replace(/[,\s_]/g, '');
  const m = s.match(/^([+-])?(\d*)(?:\.(\d*))?$/);
  if (!m || !(m[2] || m[3])) throw new Error('Enter a number such as 1204 or 56.75.');
  return { minus: m[1] === '-', whole: m[2] || '0', part: m[3] || '' };
};
const capital = s => s.replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const MONEY = {
  INR: ['rupee', 'rupees', 'paisa', 'paise'], USD: ['dollar', 'dollars', 'cent', 'cents'], EUR: ['euro', 'euros', 'cent', 'cents'],
  GBP: ['pound', 'pounds', 'penny', 'pence'], AUD: ['Australian dollar', 'Australian dollars', 'cent', 'cents'], CAD: ['Canadian dollar', 'Canadian dollars', 'cent', 'cents'],
  AED: ['dirham', 'dirhams', 'fils', 'fils'],
};
export const amountWords = (text, currency, indian) => {
  const { minus, whole: w, part } = readDecimal(text);
  if (minus) throw new Error('A cheque amount cannot be negative.');
  const cents = Math.round(Number(`0.${part || 0}`) * 100);
  const units = BigInt(w) + (cents === 100 ? 1n : 0n), small = cents % 100;
  const say = indian ? inWordsIndian : inWords, [one, many, sub, subs] = MONEY[currency];
  const bits = [];
  if (units || !small) bits.push(`${say(units)} ${units === 1n ? one : many}`);
  if (small) bits.push(`${say(small)} ${small === 1 ? sub : subs}`);
  return `${bits.join(' and ')} only`.replace(/^./, c => c.toUpperCase());
};

export default [
  util('unit-converter', 'ruler', 'Unit converter', 'Convert length, weight, volume, speed, time, data, energy and pressure.', {
    fields: [num('value', 'Amount', 1), sel('from', 'From', ALL, 'length:km', { wide: true })],
    run: v => { const [group, unit] = v.from.split(':'); need(v.value, 'the amount'); return { rows: [['Starting amount', `${exact(v.value)} ${unit}`]], table: { head: ['Unit', 'Name', 'Amount'], rows: convert(group, v.value, unit).map(u => [u.symbol, u.name, exact(u.value)]), name: `${group}.csv` } }; },
  }),
  converter('length-converter', 'ruler', 'Length converter', 'Metres, feet, miles and other lengths.', 'length', 'm', 'ft'),
  converter('weight-converter', 'weight', 'Weight converter', 'Kilograms, pounds, ounces and other weights.', 'weight', 'kg', 'lb'),
  util('temperature-converter', 'thermometer', 'Temperature converter', 'Celsius, Fahrenheit, Kelvin and Rankine.', {
    fields: [num('value', 'Temperature', 25), sel('from', 'Scale', Object.entries(TEMPS).map(([k, t]) => [k, t[0]]), 'C')],
    run: v => { const c = TEMPS[v.from][1](need(v.value, 'the temperature')); return { rows: Object.entries(TEMPS).filter(([k]) => k !== v.from).map(([k, t]) => [t[0], `${fmt(t[2](c), 2)} ${degree(k)}`]), note: c < -273.15 - 1e-9 ? 'That is below absolute zero, so no real thing can be that cold.' : undefined }; },
  }),
  converter('speed-converter', 'gauge', 'Speed converter', 'Kilometres or miles an hour, knots and more.', 'speed', 'km/h', 'mph', 100),
  converter('area-converter', 'square', 'Area converter', 'Square metres, square feet, acres and hectares.', 'area', 'ac', 'm²'),
  converter('volume-converter', 'beaker', 'Volume converter', 'Litres, gallons, cups and cooking spoons.', 'volume', 'L', 'cup'),
  converter('bytes-converter', 'hard-drive', 'Data size converter', 'Bytes to megabytes and gibibytes, in both counting styles.', 'data', 'GB', 'GiB'),

  util('aspect-ratio', 'proportions', 'Aspect ratio calculator', 'Simplify a width and height, and scale them to a new size.', {
    fields: [num('w', 'Width', 1920), num('h', 'Height', 1080), num('newW', 'New width (optional)', 1280), num('newH', 'Or new height (optional)', '')],
    run: v => {
      positive(v.w, 'width'); positive(v.h, 'height');
      const [a, b] = ratio(v.w, v.h), near = nearest(v.w / v.h);
      const rows = [['Decimal', `${fmt(v.w / v.h, 4)} : 1`], ['Shape', v.w > v.h ? 'Wide (landscape)' : v.w < v.h ? 'Tall (portrait)' : 'Square'], ['Closest common ratio', `${near.a}:${near.b}${near.off < 1e-9 ? '' : ` (${fmt(near.off * 100, 1)}% away)`}`]];
      if (Number.isFinite(v.newW)) rows.push([`At width ${fmt(v.newW)}`, `height ${fmt(v.newW * v.h / v.w, 2)}`]);
      if (Number.isFinite(v.newH)) rows.push([`At height ${fmt(v.newH)}`, `width ${fmt(v.newH * v.w / v.h, 2)}`]);
      return { headline: [`${a}:${b}`, `${fmt(v.w)} × ${fmt(v.h)}`], rows };
    },
  }),
  util('dpi-calculator', 'printer', 'DPI and print size', 'How large a picture prints, and how many pixels a print needs.', {
    fields: [num('w', 'Width in pixels', 3000), num('h', 'Height in pixels', 2000), num('dpi', 'Dots per inch', 300), num('pw', 'Print width wanted, cm (optional)', 21), num('ph', 'Print height wanted, cm (optional)', 29.7)],
    run: v => {
      positive(v.w, 'width'); positive(v.h, 'height'); positive(v.dpi, 'dots per inch');
      const inches = [v.w / v.dpi, v.h / v.dpi];
      const rows = [['Print size', `${fmt(inches[0], 2)} × ${fmt(inches[1], 2)} in`], ['In centimetres', `${fmt(inches[0] * 2.54, 2)} × ${fmt(inches[1] * 2.54, 2)} cm`], ['Megapixels', fmt(v.w * v.h / 1e6, 2)]];
      if (v.pw > 0 && v.ph > 0) rows.push([`Pixels needed for ${fmt(v.pw)} × ${fmt(v.ph)} cm`, `${Math.ceil(v.pw / 2.54 * v.dpi)} × ${Math.ceil(v.ph / 2.54 * v.dpi)}`], ['This picture at that size', `${fmt(Math.min(v.w / (v.pw / 2.54), v.h / (v.ph / 2.54)), 0)} DPI`]);
      return { rows, table: { head: ['DPI', 'Inches', 'Centimetres'], rows: [72, 150, 300, 600].map(d => [d, `${fmt(v.w / d, 2)} × ${fmt(v.h / d, 2)}`, `${fmt(v.w / d * 2.54, 1)} × ${fmt(v.h / d * 2.54, 1)}`]) } };
    },
  }),
  util('resolution-calculator', 'monitor', 'Resolution calculator', 'Pixel count, shape and sharpness of a screen or picture.', {
    fields: [num('w', 'Width in pixels', 2560), num('h', 'Height in pixels', 1440), num('inch', 'Screen diagonal, inches (optional)', 27)],
    run: v => {
      positive(v.w, 'width'); positive(v.h, 'height');
      const [a, b] = ratio(v.w, v.h), pixels = v.w * v.h;
      const rows = [['Pixels', pixels.toLocaleString('en-US')], ['Megapixels', fmt(pixels / 1e6, 2)], ['Shape', `${a}:${b}`], ['Uncompressed size', `${fmt(pixels * 4 / 1048576, 1)} MiB at 32 bits a pixel`], ['Compared with 1920 × 1080', `${fmt(pixels / (1920 * 1080), 2)} times the pixels`]];
      if (v.inch > 0) { const ppi = Math.hypot(v.w, v.h) / v.inch; rows.push(['Pixels per inch', fmt(ppi, 1)], ['Pixel spacing', `${fmt(25.4 / ppi, 3)} mm`], ['Screen size', `${fmt(v.w / ppi, 1)} × ${fmt(v.h / ppi, 1)} in`]); }
      return { rows };
    },
  }),
  util('number-base-converter', 'binary', 'Number base converter', 'Rewrite a whole number in binary, octal, decimal, hex or any base.', {
    fields: [line('value', 'Number', '255', { mono: true }), num('from', 'Its base (2 to 36)', 10), num('to', 'Also show base', 36)],
    run: v => { const n = readBase(v.value, whole(v.from, 'the base', 2, 36)); whole(v.to, 'the other base', 2, 36); const show = b => n.toString(b).toUpperCase(); return { rows: [['Binary', show(2)], ['Octal', show(8)], ['Decimal', show(10)], ['Hexadecimal', show(16)], ...([2, 8, 10, 16].includes(v.to) ? [] : [[`Base ${v.to}`, show(v.to)]]), ['Bits needed', (n < 0n ? -n : n).toString(2).length]] }; },
  }),
  util('roman-numerals', 'landmark', 'Roman numeral converter', 'Switch between Roman numerals and ordinary numbers, up to 3999.', {
    fields: [line('value', 'Number or numeral', '2026', { wide: true })],
    run: v => { const s = v.value.trim(); if (/^\d+$/.test(s)) { const n = whole(Number(s), 'the number', 1, 3999); return { headline: [toRoman(n), `${n} in Roman numerals`] }; } const n = fromRoman(s); return { headline: [String(n), `${s.toUpperCase()} as a number`] }; },
  }),
  util('number-to-words', 'spell-check', 'Number to words', 'Write any number out in English.', {
    fields: [line('value', 'Number', '1204567.08', { wide: true }), sel('system', 'Counting style', [['short', 'Million and billion'], ['indian', 'Lakh and crore']]), check('caps', 'Capital letters')],
    run: v => {
      const { minus, whole: w, part } = readDecimal(v.value);
      const say = v.system === 'indian' ? inWordsIndian : inWords;
      let s = `${minus ? 'minus ' : ''}${say(BigInt(w))}`;
      if (part) s += ` point ${[...part].map(d => ONES[d]).join(' ')}`;
      return { text: v.caps ? capital(s) : s, short: true };
    },
    prose: true,
  }),
  util('amount-in-words', 'banknote', 'Amount in words', 'Spell out a money amount the way a cheque needs it.', {
    fields: [line('value', 'Amount', '125430.50'), sel('currency', 'Currency', Object.keys(MONEY), 'INR'), sel('system', 'Counting style', [['indian', 'Lakh and crore'], ['short', 'Million and billion']]), check('caps', 'Capital every word', true)],
    run: v => { const s = amountWords(v.value, v.currency, v.system === 'indian'); return { text: v.caps ? capital(s) : s, short: true, note: /\.\d{3,}/.test(v.value) ? 'Rounded to two decimal places.' : undefined }; },
    prose: true,
  }),
];
