import { totals, sheet, pdf, showDate, nextNumber, amount } from '../src/assets/js/kits/documents.js';
import { CODES, homeCurrency, signOf } from '../src/assets/js/kits/currency.js';

export default async ({ test, call, assert, tools }) => {
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];
  const is = (name, id, given, check) => test(`${id}: ${name}`, async () => check(await call(id, given)));

  await test('invoice-generator: totals in order', () => {
    const t = totals([{ qty: '8', price: '60' }, { qty: '2', price: '35' }], { discount: 10, tax: 18, extra: 20, paid: 100 });
    assert.deepEqual([t.subtotal, t.discount, t.tax, t.total, t.due], [550, 55, 89.1, 604.1, 504.1]);
    assert.equal(totals([{ qty: 3, price: .1 }]).total, .3);
    assert.throws(() => totals([{ qty: 'two', price: 1 }]), /not a number/);
  });
  for (const def of tools.filter(t => t.spec)) await test(`${def.id}: makes a readable PDF`, async () => {
    const spec = def.spec;
    const doc = sheet(spec, { from: 'Asha\nRoad 1', to: 'Client', number: 'N-1', date: '2026-01-01', second: 'x', third: 'y', currency: 'USD', tax: '5', discount: '0', extra: '0', paid: '0', notes: 'Note '.repeat(80), items: Array.from({ length: 70 }, (_, i) => ({ ...spec.items[i % spec.items.length], description: `Line ${i} ${'long words '.repeat(i % 9)}` })) });
    const bytes = await pdf(doc);
    const { PDFDocument } = await import('pdf-lib');
    assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 2);
    assert.equal(doc.rows.length, 70);
    assert.ok(doc.rows.every(r => r.length === doc.columns.length));
    if (spec.noPrices) assert.ok(!doc.sums.some(s => /USD/.test(s[1])));
  });
  await test('invoice-generator: a fixed discount, never more than the subtotal', () => {
    const items = [{ qty: '8', price: '60' }, { qty: '2', price: '35' }];
    const t = totals(items, { discount: '50', discountKind: 'amount', tax: 10 });
    assert.deepEqual([t.discount, t.tax, t.total], [50, 50, 550]);
    assert.equal(totals(items, { discount: 9999, discountKind: 'amount' }).total, 0);
  });
  await test('invoice-generator: dates, signs and the next number', () => {
    assert.deepEqual(['medium', 'iso', 'dmy', 'mdy'].map(s => showDate('2026-03-05', s)), ['5 Mar 2026', '2026-03-05', '05/03/2026', '03/05/2026']);
    assert.deepEqual([nextNumber('INV-009'), nextNumber('A-1/2026'), nextNumber('draft')], ['INV-010', 'A-1/2027', 'draft']);
    const spec = tools.find(t => t.id === 'invoice-generator').spec;
    const doc = sheet(spec, { from: 'A', to: 'B', number: '1', date: '2026-03-05', currency: 'GBP', money: 'sign', dates: 'dmy', title: 'Tax invoice', qtyLabel: 'Units', items: spec.items });
    assert.deepEqual([doc.title, doc.columns[1], doc.sums.at(-1)[1], doc.facts[1][1]], ['Tax invoice', 'Units', '£550.00', '05/03/2026']);
  });
  await test('invoice-generator: every paper size, direction and style reaches the PDF', async () => {
    const spec = tools.find(t => t.id === 'invoice-generator').spec;
    const { PDFDocument } = await import('pdf-lib');
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjLwAAAABJRU5ErkJggg==';
    for (const [size, w, h] of [['a4', 595, 842], ['letter', 612, 792], ['legal', 612, 1008], ['a5', 420, 595]]) for (const landscape of [false, true]) for (const style of ['clean', 'band', 'ruled']) {
      const bytes = await pdf(sheet(spec, { from: 'Asha Design\nRoad 1', to: 'Client Ltd\nStreet', number: 'N-7', date: '2026-01-01', second: '2026-01-15', currency: 'USD', tax: '10', discount: '5', discountKind: 'amount', notes: 'Thanks', terms: 'Pay within 14 days', title: 'A rather long heading for a tax invoice', size, landscape, style, accent: '#5b3a6e', logo: dot, items: spec.items }));
      const first = (await PDFDocument.load(bytes)).getPage(0).getSize();
      assert.deepEqual([first.width, first.height], landscape ? [h, w] : [w, h], `${size} ${landscape}`);
      const read = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise, items = [];
      assert.ok(read.numPages <= (size === 'a5' || landscape ? 2 : 1), `${size} ${landscape} ${style}: ${read.numPages} pages`);
      for (let n = 1; n <= read.numPages; n++) items.push(...(await (await read.getPage(n)).getTextContent()).items.filter(i => i.str.trim()));
      const text = items.map(i => i.str).join(' ');
      for (const want of ['Asha Design', 'Client Ltd', 'N-7', 'USD 599.50', 'Pay within 14 days']) assert.ok(text.includes(want), `${size} ${style}: ${want} missing in ${text}`);
      assert.ok(items.every(i => i.transform[4] >= 20 && i.transform[4] + i.width <= first.width - 20), `${size} ${style}: text off the page`);
    }
  });
  await test('invoice-generator: the usual currency for the place, time zone first', () => {
    assert.equal(homeCurrency({ timeZone: 'Asia/Kolkata', languages: ['en-US'] }), 'INR');
    assert.equal(homeCurrency({ timeZone: 'Asia/Calcutta' }), 'INR');
    assert.equal(homeCurrency({ timeZone: 'Etc/UTC', languages: ['en', 'hi-IN'] }), 'INR');
    assert.equal(homeCurrency({ timeZone: 'Europe/London', languages: ['en-US'] }), 'GBP');
    assert.equal(homeCurrency({}), 'USD');
  });
  await test('invoice-generator: sums are written the way each currency is read', () => {
    assert.equal(amount(1234567.5, 'INR', true), '₹12,34,567.50');
    assert.equal(amount(1234567.5, 'INR', false), 'INR 12,34,567.50');
    assert.equal(amount(1234567.5, 'USD', true), '$1,234,567.50');
    assert.equal(amount(1234.6, 'JPY', true), '¥1,235');
    assert.equal(amount(-1234.5, 'EUR', true, 'eu'), '-€1.234,50');
    assert.equal(amount(1234.5, 'CHF', true, 'space'), 'CHF 1\u00a0234,50');
    assert.equal(totals([{ qty: 3, price: '1.2345' }], { decimals: 3 }).total, 3.704);
    assert.equal(totals([{ qty: 3, price: 33.4 }], { decimals: 0 }).total, 100);
    assert.ok(CODES.length > 150 && new Set(CODES).size === CODES.length);
  });
  await test('invoice-generator: every currency reaches the PDF, signs included', async () => {
    const spec = tools.find(t => t.id === 'invoice-generator').spec;
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    for (const currency of CODES) {
      const doc = sheet(spec, { from: 'Asha', to: 'Client', number: '1', date: '2026-01-01', currency, money: 'sign', tax: '18', items: [{ description: 'Work', qty: '1', price: '125000' }] });
      const bytes = await pdf(doc);
      const read = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
      const text = (await (await read.getPage(1)).getTextContent()).items.map(i => i.str).join('').replace(/\s/g, '');
      for (const [, value] of doc.sums) assert.ok(text.includes(value.replace(/\s/g, '')), `${currency}: ${value} missing in ${text}`);
      if (signOf(currency)) assert.ok(doc.sums.at(-1)[1].startsWith(signOf(currency)), currency);
    }
  });
  await test('invoice-generator: letters outside the PDF fonts are explained', async () => {
    const def = tools.find(t => t.id === 'invoice-generator');
    await assert.rejects(pdf(sheet(def.spec, { from: 'आशा', to: '', number: '1', date: '', currency: 'INR', items: def.spec.items })), /Print or save as PDF/);
  });

  await is('margin and markup', 'profit-margin', { cost: 60, price: 100, units: 2 }, o => { assert.equal(o.headline[0], '40%'); assert.equal(row(o, 'Markup'), '66.67%'); assert.equal(row(o, 'Total profit'), '80.00'); });
  await is('from margin', 'markup-calculator', { cost: 60, by: 'margin', rate: 40 }, o => assert.equal(o.headline[0], '100.00'));
  await is('units', 'break-even-calculator', { fixed: 1000, price: 30, variable: 10, target: 500 }, o => { assert.equal(o.headline[0], '50 units'); assert.equal(row(o, 'Units for a profit of 500.00'), '75'); });
  await is('growth', 'revenue-calculator', { text: 'a, 10, 10', growth: 10, months: 2 }, o => assert.equal(row(o, 'Total over 2 months'), '210.00'));
  await is('tiers', 'commission-calculator', {}, o => assert.equal(o.headline[0], '6,600.00'));
  await is('year', 'salary-calculator', { pay: 10, per: 'hour', hours: 40, days: 5, weeks: 50 }, o => assert.equal(o.table.rows.at(-1)[1], '20,000.00'));
  await is('compound', 'roi-calculator', { cost: 100, value: 121, years: 2 }, o => { assert.equal(o.headline[0], '21%'); assert.equal(row(o, 'A year, compounded'), '10%'); });
  await is('ads', 'roas-calculator', {}, o => { assert.equal(o.headline[0], '4.5×'); assert.equal(row(o, 'ROAS needed to break even'), '2.5×'); });
  await is('rate', 'conversion-rate', { done: 50, visitors: 1000, goal: 10 }, o => { assert.equal(o.headline[0], '5%'); assert.equal(row(o, 'Visitors needed at today’s rate'), '2,000'); });
  await is('ctr', 'ctr-calculator', { clicks: 5, views: 1000 }, o => assert.equal(o.headline[0], '0.5%'));
  await is('cpm', 'cpm-calculator', { find: 'cpm', cost: 500, views: 100000 }, o => assert.equal(o.headline[0], '5.00'));
  await is('cpc', 'cpc-calculator', { cost: 100, clicks: 50, conversions: 5 }, o => assert.equal(o.headline[0], '2.00'));
  await is('hourly', 'freelance-rate-calculator', { income: 75, costs: 0, tax: 25, weeks: 10, hours: 10, profit: 0 }, o => assert.equal(o.headline[0], '1.00'));
};
