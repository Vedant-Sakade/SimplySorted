// Expected answers for the calculators, worked out independently of the tools.
import { evaluate } from '../src/assets/js/kits/expr.js';
import { inWords, inWordsIndian, amountWords, toRoman, fromRoman } from '../src/assets/js/kits/utils-units.js';
import { isPrime, factors, readFraction } from '../src/assets/js/kits/utils-math.js';
import { instalment, schedule, hms } from '../src/assets/js/kits/utils-money.js';
import { between, day, isoWeek, weekStart, fromZone, offsetOf, seconds, addDurations } from '../src/assets/js/kits/utils-time.js';
import { qrMatrix, readQr, wifiText, vcard, CODE128, CODE39, code128, code39, ean13, ean8, upca, checkDigit } from '../src/assets/js/kits/utils-codes.js';

export default async ({ test, call, assert }) => {
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];
  const is = (name, id, given, check) => test(`${id}: ${name}`, async () => check(await call(id, given)));
  const fails = (name, id, given, message) => test(`${id}: ${name}`, () => assert.rejects(async () => call(id, given), message));
  const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
  const n = text => Number(String(text).replace(/[^\d.eE+-]/g, ''));

  await test('scientific-calculator: order of working', () => {
    const e = (s, o) => evaluate(s, o);
    assert.equal(e('2+3*4'), 14); assert.equal(e('(2+3)*4'), 20); assert.equal(e('-2^2'), -4); assert.equal(e('2^3^2'), 512); assert.equal(e('2^-1'), .5);
    assert.equal(e('10-4-3'), 3); assert.equal(e('100/10/5'), 2); assert.equal(e('5!'), 120); assert.equal(e('50%*8'), 4); assert.equal(e('17 mod 5'), 2);
    assert.equal(e('2(3+1)'), 8); near(e('2pi'), 2 * Math.PI); assert.equal(e('sqrt(16)+√9'), 7); assert.equal(e('max(2,9,4)'), 9); assert.equal(e('round(2.675,2)'), 2.68);
    near(e('sin(30)', { mode: 'deg' }), .5); near(e('cos(pi)'), -1); near(e('asin(1)', { mode: 'deg' }), 90); assert.equal(e('log(1000)'), 3); near(e('log(8,2)'), 3); assert.equal(e('ans*2', { vars: { ans: 21 } }), 42);
    assert.equal(e('1.5e3'), 1500); assert.equal(e('(1+2'), 3); assert.equal(e('7 × 6 ÷ 2 − 1'), 20);
    for (const bad of ['', '2+', '2 3', 'foo(2)', 'constructor', 'sqrt(-1)', '2)', '$', 'tan(90)']) assert.throws(() => e(bad, { mode: 'deg' }), `${bad} should fail`);
  });

  await is('miles', 'length-converter', { value: 1, from: 'mi', to: 'm' }, o => assert.equal(o.headline[0], '1,609.344 m'));
  await is('pounds', 'weight-converter', { value: 1, from: 'lb', to: 'g' }, o => assert.equal(o.headline[0], '453.59237 g'));
  await is('boiling', 'temperature-converter', { value: 100, from: 'C' }, o => { assert.equal(row(o, 'Fahrenheit'), '212 °F'); assert.equal(row(o, 'Kelvin'), '373.15 K'); });
  await is('minus forty', 'temperature-converter', { value: -40, from: 'F' }, o => assert.equal(row(o, 'Celsius'), '-40 °C'));
  await is('acre', 'area-converter', {}, o => assert.equal(o.headline[0], '4,046.856422 m²'));
  await is('gallon', 'volume-converter', { value: 1, from: 'gal', to: 'L' }, o => assert.equal(o.headline[0], '3.785411784 L'));
  await is('gibibytes', 'bytes-converter', { value: 1, from: 'GiB', to: 'B' }, o => assert.equal(o.headline[0], '1,073,741,824 B'));
  await is('general', 'unit-converter', { value: 2, from: 'time:h' }, o => assert.equal(o.table.rows.find(r => r[0] === 'min')[2], '120'));
  await is('16:9', 'aspect-ratio', { w: 1920, h: 1080, newW: 1280, newH: NaN }, o => { assert.equal(o.headline[0], '16:9'); assert.equal(row(o, 'At width 1,280'), 'height 720'); });
  await is('print', 'dpi-calculator', { w: 3000, h: 1500, dpi: 300 }, o => assert.equal(row(o, 'Print size'), '10 × 5 in'));
  await is('ppi', 'resolution-calculator', { w: 1920, h: 1080, inch: 24 }, o => assert.equal(row(o, 'Pixels per inch'), '91.8'));
  await is('bases', 'number-base-converter', { value: 'ff', from: 16, to: 36 }, o => { assert.equal(row(o, 'Decimal'), '255'); assert.equal(row(o, 'Binary'), '11111111'); assert.equal(row(o, 'Base 36'), '73'); });
  await is('huge', 'number-base-converter', { value: '18446744073709551615', from: 10 }, o => assert.equal(row(o, 'Hexadecimal'), 'FFFFFFFFFFFFFFFF'));
  await test('roman-numerals: all of them round trip', () => { for (let i = 1; i < 4000; i++) assert.equal(fromRoman(toRoman(i)), i); assert.equal(toRoman(1994), 'MCMXCIV'); for (const bad of ['IIII', 'VX', 'ABC', '']) assert.throws(() => fromRoman(bad)); });
  await test('number-to-words: spelling', () => { assert.equal(inWords(0), 'zero'); assert.equal(inWords(1000001), 'one million one'); assert.equal(inWords(215), 'two hundred fifteen'); assert.equal(inWords(-42), 'minus forty-two'); assert.equal(inWordsIndian(12345678), 'one crore twenty-three lakh forty-five thousand six hundred seventy-eight'); });
  await test('amount-in-words: cheques', () => { assert.equal(amountWords('125430.50', 'INR', true), 'One lakh twenty-five thousand four hundred thirty rupees and fifty paise only'); assert.equal(amountWords('1.01', 'USD', false), 'One dollar and one cent only'); assert.equal(amountWords('0.999', 'GBP', false), 'One pound only'); assert.equal(amountWords('0.05', 'EUR', false), 'Five cents only'); });

  await is('share', 'percentage-calculator', { x: 15, y: 240 }, o => assert.equal(row(o, '15% of 240'), '36'));
  await is('up', 'percentage-change', { from: 80, to: 100 }, o => assert.equal(o.headline[0], '+25%'));
  await is('split', 'ratio-calculator', { ratio: '1.5:3', total: 90 }, o => { assert.equal(o.headline[0], '1 : 2'); assert.equal(o.table.rows[1][2], '60'); });
  await is('cross', 'proportion-calculator', {}, o => assert.equal(o.headline[0], '20'));
  await is('stats', 'average-calculator', { text: '2 4 4 4 5 5 7 9' }, o => { assert.equal(o.headline[0], '5'); assert.equal(row(o, 'Median'), '4.5'); assert.equal(row(o, 'Mode'), '4'); });
  await is('weights', 'weighted-average', { text: '10 1\n20 3' }, o => assert.equal(o.headline[0], '17.5'));
  await test('prime-checker: against a sieve', () => { const N = 20000, no = new Uint8Array(N); for (let i = 2; i < N; i++) if (!no[i]) for (let j = i * i; j < N; j += i) no[j] = 1; for (let i = 0; i < N; i++) assert.equal(isPrime(BigInt(i)), i > 1 && !no[i], String(i)); assert.ok(isPrime(2n ** 61n - 1n)); assert.ok(!isPrime(3215031751n)); assert.deepEqual(factors(360n), [2, 2, 2, 3, 3, 5]); });
  await is('gcd', 'gcd-lcm', { value: '48, 180' }, o => { assert.equal(row(o, 'Greatest common divisor'), '12'); assert.equal(row(o, 'Least common multiple'), '720'); });
  await is('20!', 'factorial-calculator', { n: 20 }, o => assert.equal(o.text, '2432902008176640000'));
  await is('100! zeros', 'factorial-calculator', { n: 100 }, o => { assert.equal(row(o, 'Zeros at the end'), 24); assert.equal(o.text.length, 158); });
  await is('cube root of negative', 'exponent-calculator', { base: -8, power: 2, root: 3 }, o => assert.equal(row(o, 'Root 3 of -8'), '-2'));
  await is('log', 'logarithm-calculator', {}, o => assert.equal(o.headline[0], '3'));
  await is('negative remainder', 'modulo-calculator', {}, o => { assert.equal(row(o, 'Remainder, keeping the sign of the number'), '-2'); assert.equal(row(o, 'Remainder, keeping the sign of the divisor'), '3'); });
  await is('two roots', 'quadratic-solver', {}, o => assert.equal(o.headline[0], 'x = 2  or  x = 3'));
  await is('complex', 'quadratic-solver', { a: 1, b: 2, c: 5 }, o => assert.equal(o.headline[0], 'x = -1 ± 2i'));
  await is('mixed numbers', 'fraction-calculator', {}, o => { assert.equal(o.headline[0], '15/8'); assert.equal(o.headline[1], 'or 1 7/8'); });
  await test('fraction-calculator: reading', () => { assert.deepEqual(readFraction('0.75'), [3n, 4n]); assert.deepEqual(readFraction('-1 1/2'), [-3n, 2n]); assert.throws(() => readFraction('1/0')); });

  await test('loan-calculator: textbook payment and a schedule that ends at nothing', () => { near(instalment(100000, .01, 12), 8884.878867, 1e-5); const s = schedule(100000, .01, 12); near(s.at(-1).left, 0); near(s.reduce((a, r) => a + r.principal, 0), 100000); assert.equal(instalment(1200, 0, 12), 100); });
  await is('payment', 'emi-calculator', { amount: 100000, rate: 12, months: 12 }, o => { assert.equal(o.headline[0], '8,884.88'); assert.equal(o.table.rows.length, 12); });
  await is('annual', 'compound-interest', { principal: 1000, rate: 10, years: 2, n: '1', add: 0 }, o => assert.equal(o.headline[0], '1,210.00'));
  await is('simple', 'simple-interest', { principal: 1000, rate: 10, time: 6, unit: 'm' }, o => assert.equal(o.headline[0], '50.00'));
  await is('doubling', 'cagr-calculator', { start: 100, end: 400, years: 2 }, o => assert.equal(o.headline[0], '100%'));
  await is('no return', 'sip-calculator', { monthly: 100, rate: 0, years: 1, step: 0 }, o => assert.equal(o.headline[0], '1,200.00'));
  await is('reaches target', 'savings-goal', { goal: 1200, have: 0, rate: 0, years: 1 }, o => assert.equal(o.headline[0], '100.00'));
  await is('inside price', 'vat-calculator', {}, o => { assert.equal(row(o, 'Before tax'), '1,000.00'); assert.equal(row(o, 'Tax'), '180.00'); });
  await is('stacked', 'discount-calculator', { price: 100, off: 50, extra: 10, tax: 0 }, o => assert.equal(o.headline[0], '45.00'));
  await is('even', 'tip-calculator', { bill: 100, tip: 20, people: 4, round: false }, o => assert.equal(o.headline[0], '30.00'));
  await is('settles', 'split-bill', { text: 'A 30\nB 0\nC 0' }, o => assert.deepEqual(o.table.rows, [['B', 'A', '10.00'], ['C', 'A', '10.00']]));
  await is('cheapest', 'unit-price', {}, o => assert.equal(o.headline[0], 'Bulk bag'));
  await is('bmi', 'bmi-calculator', { units: 'metric', height: 200, weight: 80 }, o => assert.equal(o.headline[0], '20'));
  await is('mifflin', 'calorie-calculator', { sex: 'm', age: 30, height: 180, weight: 80, activity: '1.2' }, o => assert.equal(row(o, 'At complete rest'), '1,780 kcal'));
  await is('pace', 'pace-calculator', { distance: 10, unit: 'km', time: '0:50:00' }, o => assert.equal(o.headline[0], '5:00 /km'));
  await test('pace-calculator: rounding', () => assert.equal(hms(3599.7), '1:00:00'));
  await is('fuel', 'fuel-cost-calculator', { distance: 100, use: 10, unit: 'kmpl', price: 2, people: 1 }, o => assert.equal(o.headline[0], '20.00'));
  await is('kettle', 'electricity-cost-calculator', { watts: 1000, hours: 1, price: 1, count: 1 }, o => assert.equal(o.headline[0], '30.00'));

  await test('date-difference: months and leap years', () => { assert.deepEqual(between(day('2024-01-31'), day('2024-03-01')), { years: 0, months: 1, days: 1 }); assert.deepEqual(between(day('2000-02-29'), day('2001-02-28')), { years: 1, months: 0, days: 0 }); assert.throws(() => day('2026-02-30')); });
  await test('week-number: ISO edges', () => { for (const [d, y, w] of [['2021-01-01', 2020, 53], ['2024-12-30', 2025, 1], ['2026-12-31', 2026, 53], ['2026-01-05', 2026, 2]]) assert.deepEqual(isoWeek(day(d)), { year: y, week: w }, d); assert.equal(weekStart(2025, 1).toISOString().slice(0, 10), '2024-12-30'); });
  await test('timezone-converter: offsets and daylight saving', () => { assert.equal(fromZone('2026-01-15T12:00', 'Asia/Kolkata').toISOString(), '2026-01-15T06:30:00.000Z'); assert.equal(fromZone('2026-07-15T12:00', 'America/New_York').toISOString(), '2026-07-15T16:00:00.000Z'); assert.equal(offsetOf(Date.UTC(2026, 0, 15), 'America/New_York'), -300); });
  await is('days', 'date-difference', { from: '2026-01-01', to: '2026-12-31', inclusive: true }, o => assert.equal(o.headline[0], '365 days'));
  await test('time-calculator: adding', () => { assert.equal(seconds('1:30'), 5400); assert.equal(seconds('2h 15m 5s'), 8105); assert.equal(addDurations('1:00 - 90s\n+ 30m').total, 5310); assert.throws(() => seconds('soon')); });
  await is('working', 'working-days', {}, o => assert.equal(o.headline[0], '21 working days'));
  await is('month end', 'add-days', { date: '2026-01-31', way: '1', amount: 1, unit: 'm' }, o => assert.equal(o.headline[1], '2026-02-28'));
  await is('over a weekend', 'add-days', { date: '2026-01-02', way: '1', amount: 1, unit: 'b' }, o => assert.equal(o.headline[1], '2026-01-05'));
  await is('age', 'age-calculator', { born: '2000-06-15', on: '2026-06-14' }, o => { assert.equal(o.headline[0], '25 years'); assert.match(row(o, 'Next birthday'), /in 1 day$/); });
  await is('epoch', 'unix-timestamp', { value: '0' }, o => assert.equal(row(o, 'ISO 8601'), '1970-01-01T00:00:00.000Z'));

  await test('qr-generator: the code reads back', async () => {
    for (const text of ['https://example.com/a?b=1', 'Ünïcode ✓ नमस्ते', 'x'.repeat(600)]) {
      const m = await qrMatrix(text, 'M'), k = 4, size = (m.length + 8) * k, data = new Uint8ClampedArray(size * size * 4).fill(255);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (m[Math.floor(y / k) - 4]?.[Math.floor(x / k) - 4]) data.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
      assert.equal(await readQr({ data, width: size, height: size }), text);
    }
  });
  await test('wifi-qr: awkward characters are escaped', () => assert.equal(wifiText({ ssid: 'a;b', password: 'p:q\\"', type: 'WPA', hidden: true }), 'WIFI:T:WPA;S:a\\;b;P:p\\:q\\\\\\";H:true;;'));
  await test('vcard-qr: shape', () => assert.match(vcard({ first: 'A', last: 'B;C', org: '', title: '', phone: '1', email: '', url: '', address: '' }), /^BEGIN:VCARD\r\nVERSION:3\.0\r\nN:B\\;C;A;;;\r\nFN:A B\\;C\r\nTEL;TYPE=CELL:1\r\nEND:VCARD$/));
  await test('barcode-generator: Code 128 table is sound', () => { assert.equal(CODE128.length, 107); assert.equal(new Set(CODE128).size, 107); CODE128.slice(0, 106).forEach((p, i) => { assert.equal(p.length, 6, String(i)); assert.equal([...p].reduce((a, d) => a + +d, 0), 11, String(i)); assert.equal((+p[0] + +p[2] + +p[4]) % 2, 0, `bar width ${i}`); }); });
  await test('barcode-generator: Code 128 symbols', () => { assert.deepEqual(code128('AB').codes, [104, 33, 34, (104 + 33 + 68) % 103, 106]); assert.deepEqual(code128('1234').codes, [105, 12, 34, (105 + 12 + 68) % 103, 106]); assert.deepEqual(code128('A12345678').codes.slice(0, -2), [104, 33, 99, 12, 34, 56, 78]); assert.deepEqual(code128('123456a').codes.slice(0, -2), [105, 12, 34, 56, 100, 65]); });
  await test('barcode-generator: Code 39 table is sound', () => { const v = Object.values(CODE39); assert.equal(v.length, 44); assert.equal(new Set(v).size, 44); for (const p of v) { assert.equal(p.length, 9); assert.equal([...p].filter(c => c === 'w').length, 3, p); } assert.equal(code39('a').bits.length, 15 * 3 + 2); });
  await test('ean-barcode: check digits and shape', () => { assert.equal(checkDigit('400638133393'), 1); assert.equal(checkDigit('03600029145'), 2); assert.equal(checkDigit('9638507'), 4); assert.equal(ean13('4006381333931').bits.length, 95); assert.equal(upca('03600029145').text, '036000291452'); assert.equal(ean8('9638507').bits.length, 67); assert.throws(() => ean13('4006381333932'), /should be 1/); });
  await is('range respected', 'random-number', { min: 5, max: 9, count: 5, unique: true, sort: true }, o => assert.equal(o.text, '5, 6, 7, 8, 9'));
  await fails('too many', 'random-number', { min: 1, max: 3, count: 4, unique: true }, /Only 3/);
  await is('dice', 'dice-roller', { sides: '6', count: 300, add: 0 }, o => { const r = o.text.split(' ').map(Number); assert.ok(r.every(x => x >= 1 && x <= 6) && new Set(r).size === 6); });
};
