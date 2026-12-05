// The paper side of the business tools: the sums, the on-page sheet and the PDF.
import { lib } from './lib.js';
import { el, save } from '../ui.js';
import { CODES, COMMON, GROUPINGS, signOf, places, figure, currencyName, homeCurrency, here } from './currency.js';
import { PDF_SIGNS, signFont } from './signfont.js';

export const CURRENCIES = CODES;
// Width and height in points, upright.
export const PAGES = { a4: [595, 842], letter: [612, 792], legal: [612, 1008], a5: [420, 595] };
const PAGE_NAMES = [['a4', 'A4'], ['letter', 'Letter'], ['legal', 'Legal'], ['a5', 'A5']];
const ACCENTS = [['#26583f', 'Pine'], ['#1a1f1b', 'Ink'], ['#1f5673', 'Harbour'], ['#5b3a6e', 'Plum'], ['#8a3b2b', 'Brick'], ['#7a5a12', 'Ochre']];

export const pageSize = (look = {}) => { const [w, h] = PAGES[look.size] || PAGES.a4; return look.landscape ? [h, w] : [w, h]; };
const round = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
export const amount = (n, currency, sign = false, grouping = 'auto') => `${n < 0 ? '-' : ''}${(sign && signOf(currency)) || `${currency} `}${figure(Math.abs(n), currency, grouping)}`;
const number = v => { const n = Number(String(v ?? '').replace(/,/g, '').trim() || 0); if (!Number.isFinite(n)) throw new Error(`“${v}” is not a number.`); return n; };

// items: [{ ..., qty, price }]. The discount is taken before tax, either as a percentage or as a fixed sum.
export function totals(items, { discount = 0, discountKind = 'percent', tax = 0, extra = 0, paid = 0, decimals = 2 } = {}) {
  const cents = n => round(n, decimals);
  const lines = items.map(i => cents(number(i.qty) * number(i.price)));
  const subtotal = cents(lines.reduce((a, b) => a + b, 0));
  const off = discountKind === 'amount' ? Math.min(Math.max(cents(number(discount)), 0), Math.max(subtotal, 0)) : cents(subtotal * number(discount) / 100);
  const levy = cents((subtotal - off) * number(tax) / 100);
  const total = cents(subtotal - off + levy + number(extra));
  return { lines, subtotal, discount: off, tax: levy, extra: number(extra), total, paid: number(paid), due: cents(total - number(paid)) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const showDate = (text, style = 'iso') => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(text || ''));
  if (!m || style === 'iso') return text || '';
  const [, y, mo, d] = m;
  return style === 'dmy' ? `${d}/${mo}/${y}` : style === 'mdy' ? `${mo}/${d}/${y}` : `${Number(d)} ${MONTHS[mo - 1]} ${y}`;
};

// Turns a form state into the same plain description for the screen and the PDF.
export function sheet(spec, state) {
  const priced = !spec.noPrices;
  const used = state.items.filter(i => Object.values(i).some(v => String(v).trim() !== ''));
  const t = priced ? totals(used.map(i => ({ ...i, qty: spec.qtyColumn === false ? 1 : i.qty })), { ...state, decimals: places(state.currency) }) : null;
  const money = n => amount(n, state.currency, state.money === 'sign', state.grouping);
  const day = text => showDate(text, state.dates);
  const qtyLabel = String(state.qtyLabel || '').trim() || spec.qtyLabel || 'Qty';
  const columns = [...(spec.dated ? ['Date'] : []), 'Description', ...(spec.qtyColumn === false ? [] : [qtyLabel]), ...(priced ? [spec.priceLabel || 'Price', 'Amount'] : [])];
  const rows = used.map((i, k) => [...(spec.dated ? [day(i.date)] : []), i.description || '', ...(spec.qtyColumn === false ? [] : [String(i.qty || '')]), ...(priced ? [money(number(i.price)), money(t.lines[k])] : [])]);
  const sums = [];   // [label, value, is it the figure that matters]
  if (priced) {
    if (t.discount || t.tax || t.extra) sums.push(['Subtotal', money(t.subtotal)]);
    if (t.discount) sums.push([state.discountKind === 'amount' ? 'Discount' : `Discount ${number(state.discount)}%`, `- ${money(t.discount)}`]);
    if (t.tax) sums.push([`${state.taxName || 'Tax'} ${number(state.tax)}%`, money(t.tax)]);
    if (t.extra) sums.push([spec.extraLabel || 'Shipping', money(t.extra)]);
    sums.push([spec.totalLabel || 'Total', money(t.total), !t.paid]);
    if (t.paid) sums.push(['Paid', money(t.paid)], ['Balance due', money(t.due), true]);
  } else sums.push(['Total quantity', String(used.reduce((a, i) => a + number(i.qty), 0)), true]);
  const dated = spec.secondDate ? day(state.second) : state.second;
  const facts = [[`${spec.noun} number`, state.number], ['Date', day(state.date)], ...(spec.second ? [[spec.second, dated]] : []), ...(spec.third ? [[spec.third, state.third]] : [])].filter(f => String(f[1] || '').trim());
  const look = { size: PAGES[state.size] ? state.size : 'a4', landscape: !!state.landscape, accent: /^#[0-9a-f]{6}$/i.test(state.accent || '') ? state.accent : ACCENTS[0][0], style: state.style || 'clean', logo: state.logo || '' };
  return { title: String(state.title || '').trim() || spec.title, from: state.from, toLabel: spec.toLabel || 'Bill to', to: state.to, facts, columns, rows, sums, notes: state.notes, terms: state.terms, notice: spec.notice, wide: columns.indexOf('Description'), look };
}

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
// Black or white, whichever reads better on the accent.
const onAccent = hex => { const [r, g, b] = channels(hex).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .35 ? '#1a1f1b' : '#ffffff'; };

/* on the page */
export function paper(doc) {
  const [w, h] = pageSize(doc.look);
  const party = (label, text) => { const [first = '', ...rest] = String(text || '').split('\n'); return el('div', {}, el('small', {}, label), el('p', {}, el('strong', {}, first), rest.length ? `\n${rest.join('\n')}` : '')); };
  const note = (label, text) => text ? el('div', { class: 'notes' }, label ? el('small', {}, label) : null, el('p', {}, text)) : null;
  const node = el('article', { class: 'paper', 'data-paper': true, 'data-style': doc.look.style, 'data-size': doc.look.size },
    el('header', {},
      el('div', { class: 'doc-name' }, doc.look.logo ? el('img', { src: doc.look.logo, alt: 'Logo' }) : null, el('h2', {}, doc.title)),
      el('dl', {}, ...doc.facts.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))))),
    el('div', { class: 'parties' }, party('From', doc.from), doc.to !== undefined ? party(doc.toLabel, doc.to) : null),
    el('table', {}, el('thead', {}, el('tr', {}, ...doc.columns.map((c, i) => el('th', { class: i > doc.wide ? 'figure' : i < doc.wide ? 'when' : 'what' }, c)))),
      el('tbody', {}, ...doc.rows.map(r => el('tr', {}, ...r.map((c, i) => el('td', { class: i > doc.wide ? 'figure' : i < doc.wide ? 'when' : 'what' }, c)))))),
    el('dl', { class: 'sums' }, ...doc.sums.map(([k, v, strong]) => el('div', { class: strong ? 'strong' : false }, el('dt', {}, k), el('dd', {}, v)))),
    note('Notes', doc.notes), note('Terms and payment', doc.terms), note('', doc.notice));
  node.style.setProperty('--w', w);
  node.style.setProperty('--h', h);
  node.style.setProperty('--doc', doc.look.accent);
  node.style.setProperty('--on-doc', onAccent(doc.look.accent));
  return node;
}

/* as a PDF with the standard fonts, which cover Western European writing, plus currency signs */
export async function pdf(doc) {
  const pdflib = await lib('pdflib'), { PDFDocument, StandardFonts, rgb } = pdflib;
  const out = await PDFDocument.create();
  const plain = await out.embedFont(StandardFonts.Helvetica), bold = await out.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(plain.getCharacterSet());
  const every = [doc.title, doc.from, doc.to, doc.notes, doc.terms, doc.notice, ...doc.facts.flat(), ...doc.columns, ...doc.rows.flat(), ...doc.sums.flatMap(s => s.slice(0, 2))].join('');
  const missing = [...new Set([...every].filter(c => !/\s/.test(c) && !allowed.has(c.codePointAt(0)) && !PDF_SIGNS.has(c)))];
  if (missing.length) throw new Error(`The PDF fonts cannot draw ${missing.slice(0, 8).join(' ')}. Use “Print or save as PDF” instead, which handles every language.`);
  const signs = [...new Set([...every].filter(c => PDF_SIGNS.has(c)))], extra = new Map();
  if (signs.length) { extra.set(plain, await signFont(pdflib, out, signs, 'plain')); extra.set(bold, await signFont(pdflib, out, signs, 'bold')); }
  // Text cut into stretches the built-in font draws and single signs from the extra one.
  const runs = text => signs.length ? String(text).split(new RegExp(`([${signs.join('')}])`)).filter(Boolean) : [String(text)];
  const measure = (text, font, size) => runs(text).reduce((sum, part) => sum + (signs.includes(part) ? extra.get(font).width(part, size) : font.widthOfTextAtSize(part, size)), 0);
  const look = doc.look || { size: 'a4', accent: ACCENTS[0][0], style: 'clean' };
  const INK = rgb(.1, .12, .11), SOFT = rgb(.38, .42, .39), LINE = rgb(.82, .85, .8);
  const ACCENT = rgb(...channels(look.accent)), ON = rgb(...channels(onAccent(look.accent))), TINT = rgb(...channels(look.accent).map(c => 1 - (1 - c) * .09));
  const [W, H] = pageSize(look), M = W < 500 ? 32 : 48, inner = W - M * 2;
  let page = out.addPage([W, H]), y = H - M;
  const room = need => { if (y - need < M) { page = out.addPage([W, H]); y = H - M; return true; } return false; };
  const wrap = (text, font, size, width) => {
    const lines = [];
    for (const para of String(text).replace(/\t/g, ' ').split(/\r?\n/)) {
      let line = '';
      for (let word of para.split(' ')) {
        const joined = line ? `${line} ${word}` : word;
        if (measure(joined, font, size) <= width) { line = joined; continue; }
        if (line) lines.push(line);
        while (word.length > 1 && measure(word, font, size) > width) { let n = word.length - 1; while (n > 1 && measure(word.slice(0, n), font, size) > width) n--; lines.push(word.slice(0, n)); word = word.slice(n); }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  };
  const write = (text, x, top, { font = plain, size = 10, color = INK, right } = {}) => {
    let from = right === undefined ? x : right - measure(text, font, size);
    for (const part of runs(text)) {
      if (signs.includes(part)) extra.get(font).draw(page, part, from, top, size, color);
      else page.drawText(part, { x: from, y: top, size, font, color });
      from += measure(part, font, size);
    }
  };
  const block = (text, x, top, width, opts = {}) => { const list = wrap(text, opts.font || plain, opts.size || 10, width); list.forEach((l, i) => write(l, x, top - i * 14, opts)); return list.length * 14; };

  let logo = null;
  if (look.logo) {
    const bytes = Uint8Array.from(atob(look.logo.split(',')[1]), c => c.charCodeAt(0));
    const image = look.logo.startsWith('data:image/jpeg') ? await out.embedJpg(bytes) : await out.embedPng(bytes);
    const k = Math.min(150 / image.width, 48 / image.height, 1);
    logo = { image, width: image.width * k, height: image.height * k };
  }

  /* the heading: logo and title on the left, the facts on the right */
  const band = look.style === 'band', titleSize = W < 500 ? 19 : 24;
  const factText = doc.facts.map(([k, v]) => [`${k}  `, String(v)]);
  const factWidth = Math.min(inner * .55, Math.max(0, ...factText.map(([k, v]) => measure(k, plain, 9.5) + measure(v, bold, 9.5))));
  const titles = wrap(doc.title, bold, titleSize, inner - factWidth - 18);
  const left = (logo ? logo.height + 10 : 0) + titles.length * (titleSize + 4);
  const facts = factText.flatMap(([k, v]) => wrap(v, bold, 9.5, factWidth - measure(k, plain, 9.5)).map((part, i) => [i ? '' : k, part]));
  const tall = Math.max(left, facts.length * 14);
  if (band) page.drawRectangle({ x: 0, y: H - M - tall - 18, width: W, height: M + tall + 18, color: ACCENT });
  if (logo) {
    if (band) page.drawRectangle({ x: M - 5, y: H - M - logo.height - 5, width: logo.width + 10, height: logo.height + 10, color: rgb(1, 1, 1) });
    page.drawImage(logo.image, { x: M, y: H - M - logo.height, width: logo.width, height: logo.height });
  }
  titles.forEach((t, i) => write(t, M, H - M - (logo ? logo.height + 10 : 0) - titleSize * .8 - i * (titleSize + 4), { font: bold, size: titleSize, color: band ? ON : ACCENT }));
  facts.forEach(([k, v], i) => { const at = H - M - 9 - i * 14; write(v, 0, at, { font: bold, size: 9.5, color: band ? ON : INK, right: W - M }); if (k) write(k, 0, at, { size: 9.5, color: band ? ON : SOFT, right: W - M - measure(v, bold, 9.5) }); });
  y = H - M - tall - 18;
  if (!band) page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: look.style === 'ruled' ? 1 : 2, color: ACCENT });
  y -= 24;

  /* who it is from and for */
  const half = (inner - 24) / 2;
  const person = (label, text, x) => { write(label, x, y, { size: 9, color: ACCENT, font: bold }); const [first = '', ...rest] = String(text || '').split('\n'); const used = block(first, x, y - 16, half, { font: bold }); return used + 16 + (rest.length ? block(rest.join('\n'), x, y - 16 - used, half) : 0); };
  let parties = person('From', doc.from, M);
  if (doc.to !== undefined) parties = Math.max(parties, person(doc.toLabel, doc.to, M + half + 24));
  y -= parties + 20;

  /* the lines */
  const n = doc.columns.length, wide = doc.wide, figures = n - wide - 1;
  const figureWidth = Math.min(figures > 1 ? 92 : 80, inner * .19), dateWidth = wide ? Math.min(70, inner * .17) : 0;
  const descWidth = inner - dateWidth * wide - figureWidth * figures;
  const widths = doc.columns.map((_, i) => i < wide ? dateWidth : i === wide ? descWidth : figureWidth);
  const x = i => M + widths.slice(0, i).reduce((a, b) => a + b, 0);
  const rule = at => page.drawLine({ start: { x: M, y: at }, end: { x: W - M, y: at }, thickness: .7, color: LINE });
  const cell = (text, i, top, opts) => write(text, x(i) + (i === 0 ? 4 : 2), top, { ...opts, ...(i > wide ? { right: x(i) + widths[i] - 4 } : {}) });
  const head = () => {
    page.drawRectangle({ x: M, y: y - 7, width: inner, height: 21, color: TINT });
    doc.columns.forEach((c, i) => cell(wrap(c, bold, 9, widths[i] - 8)[0], i, y, { font: bold, size: 9, color: INK }));
    y -= 24;
  };
  head();
  let above = y + 17;   // the line, or heading band, over the row being drawn
  for (const r of doc.rows) {
    const cells = r.map((c, i) => wrap(c, plain, 9.5, widths[i] - 8));
    const height = Math.max(...cells.map(c => c.length)) * 13;
    if (room(height + 10)) { head(); above = y + 17; }
    cells.forEach((c, i) => c.forEach((l, k) => cell(l, i, y - k * 13, { size: 9.5 })));
    const below = y - height + 4.5;   // clear of the letters above it and below it
    if (look.style === 'ruled') for (let i = 0; i <= n; i++) page.drawLine({ start: { x: i === n ? W - M : x(i), y: above }, end: { x: i === n ? W - M : x(i), y: below }, thickness: .7, color: LINE });
    rule(below); above = below;
    y -= height + 9;
  }

  /* the sums */
  y -= 10; room(doc.sums.length * 20 + 10);
  const sumWidth = Math.min(250, inner);
  for (const [k, v, strong] of doc.sums) {
    if (strong) page.drawRectangle({ x: W - M - sumWidth, y: y - 7, width: sumWidth, height: 22, color: TINT });
    const opts = { font: strong ? bold : plain, size: strong ? 11.5 : 10 };
    write(k, W - M - sumWidth + 8, y, opts); write(v, 0, y, { ...opts, right: W - M - 8 });
    y -= strong ? 24 : 18;
  }
  for (const [label, text] of [['Notes', doc.notes], ['Terms and payment', doc.terms], ['', doc.notice]]) {
    if (!text) continue;
    y -= 12; room(label ? 28 : 14);
    if (label) { write(label, M, y, { size: 9, font: bold, color: ACCENT }); y -= 14; }
    for (const l of wrap(text, plain, 9.5, inner)) { room(13); write(l, M, y, { size: 9.5, color: SOFT }); y -= 13; }
  }
  return out.save();
}

/* the whole editor */
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key, value) => { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); } catch {} };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// INV-009 -> INV-010. A number without digits at the end stays as it is.
export const nextNumber = text => String(text || '').replace(/\d+(?=\D*$)/, d => String(Number(d) + 1).padStart(d.length, '0'));
// What a new document keeps from the one before it.
const LOOK = ['from', 'currency', 'money', 'grouping', 'picked', 'dates', 'size', 'landscape', 'accent', 'style', 'taxName', 'tax', 'terms', 'qtyLabel', 'title'];

// A picture of any kind, made small enough to remember and plain enough for a PDF.
async function logoFrom(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url;
    await image.decode().catch(() => { throw new Error('That picture could not be opened.'); });
    const w = image.naturalWidth || 600, h = image.naturalHeight || 200, k = Math.min(1, 480 / w, 240 / h);
    const canvas = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

export function editor(root, spec) {
  const today = new Date(), draftKey = `ss.doc.${spec.file}`;
  const fresh = () => ({
    from: read('ss.sender') || 'Your name or business\nStreet, city\nemail@example.com', to: spec.toLabel === null ? undefined : 'Client name\nStreet, city', number: spec.sample, date: iso(today),
    second: spec.secondDate ? iso(new Date(today.getTime() + 14 * 86400000)) : '', third: '', title: '', qtyLabel: '', currency: read('ss.currency') || homeCurrency(here()), money: read('ss.money') || 'sign', grouping: read('ss.grouping') || 'auto', picked: false, dates: 'medium',
    taxName: 'Tax', tax: '0', discount: '0', discountKind: 'percent', extra: '0', paid: '0', notes: spec.notes || '', terms: '',
    size: 'a4', landscape: false, accent: ACCENTS[0][0], style: 'clean', logo: read('ss.logo') || '',
    items: spec.items.map(i => ({ ...i })),
  });
  let saved; try { saved = JSON.parse(read(draftKey)); } catch {}
  // Drafts saved before currencies were chosen by region all say USD; that was never a choice.
  if (saved && !saved.picked) { if (saved.currency && saved.currency !== 'USD') saved.picked = true; else { delete saved.currency; delete saved.money; } }
  const state = saved && Array.isArray(saved.items) ? { ...fresh(), ...saved, logo: read('ss.logo') || '' } : fresh();

  const status = el('p', { class: 'status', role: 'status' });
  const holder = el('div', { class: 'paper-holder', 'data-fit': 'page' });
  const frame = el('div', { class: 'paper-frame' }, holder);
  const count = el('p', { class: 'hint', 'data-count': true });
  const pageRule = el('style');
  let doc = null, queued;
  // An untouched currency is not saved with the draft, so the visitor's usual one keeps applying.
  const remember = () => { const { logo, ...rest } = state; if (!rest.picked) { delete rest.currency; delete rest.money; delete rest.grouping; } keep(draftKey, JSON.stringify(rest)); };
  // How many sheets the preview covers, with a dashed line where each one ends.
  const measure = () => {
    const node = holder.firstElementChild;
    if (!node || !node.clientWidth || !doc) return;
    node.querySelectorAll('.page-end').forEach(n => n.remove());
    node.style.minHeight = '';
    const [w, h] = pageSize(doc.look), one = node.clientWidth * h / w, sheets = Math.max(1, Math.ceil(node.scrollHeight / one - .01));
    node.style.minHeight = `${sheets * one}px`;
    for (let i = 1; i < sheets; i++) { const line = el('i', { class: 'page-end', 'aria-hidden': 'true' }); line.style.top = `${i * one}px`; node.append(line); }
    const name = PAGE_NAMES.find(p => p[0] === doc.look.size)[1];
    count.textContent = `${name}, ${doc.look.landscape ? 'landscape' : 'portrait'}. ${sheets === 1 ? 'Fits on one page.' : `About ${sheets} pages.`}`;
  };
  const draw = () => {
    status.textContent = ''; delete status.dataset.error;
    try {
      doc = sheet(spec, state);
      holder.replaceChildren(paper(doc));
      const [w, h] = pageSize(doc.look);
      holder.style.setProperty('--w', w); holder.style.setProperty('--h', h);
      pageRule.textContent = `@page { size: ${w}pt ${h}pt; margin: 36pt; }`;
      measure();
      sums();
    } catch (error) { doc = null; status.textContent = error.message; status.dataset.error = ''; }
    clearTimeout(queued); queued = setTimeout(remember, 250);
  };
  new ResizeObserver(() => requestAnimationFrame(measure)).observe(frame);
  document.fonts?.ready.then(measure);

  const MONEY = ['currency', 'money', 'grouping'];
  const set = (source, key, value) => {
    source[key] = value;
    if (source === state && key === 'from') keep('ss.sender', value);
    if (source === state && MONEY.includes(key)) { state.picked = true; for (const k of MONEY) keep(`ss.${k}`, state[k]); }
    draw();
  };
  const input = (key, label, { type = 'text', rows, wide, source = state, placeholder, bare } = {}) => {
    const node = rows ? el('textarea', { class: 'input short', rows, 'data-id': key, placeholder }) : el('input', { class: 'input', type, 'data-id': key, step: type === 'number' ? 'any' : false, autocomplete: 'off', placeholder, 'aria-label': bare ? label : null });
    node.value = source[key] ?? '';
    node.addEventListener('input', () => set(source, key, node.value));
    return bare ? node : el('label', { class: `field${wide ? ' wide' : ''}` }, el('span', {}, label), node);
  };
  const option = ([v, text]) => el('option', { value: v }, text);
  const choose = (key, label, choices, groups) => {
    const node = el('select', { class: 'input', 'data-id': key }, ...(groups ? choices.map(([name, list]) => el('optgroup', { label: name }, ...list.map(option))) : choices.map(option)));
    node.value = state[key];
    node.addEventListener('change', () => { set(state, key, node.value); if (MONEY.includes(key)) { drawItems(); nameMoney(); } });
    return el('label', { class: 'field' }, el('span', {}, label), node);
  };
  // A row of buttons where one is pressed.
  const pick = (key, label, choices) => {
    const group = el('div', { class: 'segmented', role: 'group', 'aria-label': label });
    const paint = () => [...group.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === String(state[key]))));
    group.append(...choices.map(([v, text]) => el('button', { type: 'button', 'data-set': key, 'data-value': String(v), onclick: () => { set(state, key, v); paint(); if (key === 'discountKind') drawItems(); } }, text)));
    paint();
    return el('div', { class: 'field' }, el('span', {}, label), group);
  };
  const part = (title, ...kids) => el('section', { class: 'box doc-part' }, el('h2', {}, title), ...kids);

  /* which money */
  const currencies = () => {
    const label = code => [code, `${code} · ${currencyName(code)}${signOf(code) ? ` (${signOf(code)})` : ''}`];
    const first = [...new Set([homeCurrency(here()), ...COMMON])];
    const field = choose('currency', 'Currency', [['Common', first.map(label)], ['Every currency, by code', CODES.map(label)]], true);
    field.classList.add('wide');
    return field;
  };
  // The two ways of writing a sum, shown with the chosen currency.
  const nameMoney = () => {
    const node = root.querySelector('select[data-id=money]');
    if (!node) return;
    node.querySelector('[value=sign]').textContent = `Sign: ${amount(1234567, state.currency, true, state.grouping)}`;
    node.querySelector('[value=code]').textContent = `Letters: ${amount(1234567, state.currency, false, state.grouping)}`;
  };

  /* the lines */
  const items = el('div', { class: 'lines' }), running = el('dl', { class: 'stats running' });
  const priced = !spec.noPrices, counted = spec.qtyColumn !== false;
  const lineTotal = item => { try { return amount(totals([{ qty: counted ? item.qty : 1, price: item.price }], { decimals: places(state.currency) }).total, state.currency, state.money === 'sign', state.grouping); } catch { return '—'; } };
  const sums = () => { running.replaceChildren(...(doc?.sums || []).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))); };
  const drawItems = () => {
    items.replaceChildren(...state.items.map((item, i) => {
      const total = priced ? el('output', { class: 'line-total' }, lineTotal(item)) : null;
      const move = by => { const [it] = state.items.splice(i, 1); state.items.splice(i + by, 0, it); drawItems(); draw(); };
      const small = (act, text, label, run, off) => el('button', { class: 'button button-small', type: 'button', 'data-line': act, 'aria-label': `${label} item ${i + 1}`, title: label, disabled: off, onclick: run }, text);
      const box = el('fieldset', { class: 'line' },
        el('legend', { class: 'sr' }, `Item ${i + 1}`),
        input('description', `Item ${i + 1} description`, { source: item, bare: true, placeholder: 'What it is' }),
        el('div', { class: 'line-figures' },
          spec.dated ? input('date', 'Date', { type: 'date', source: item }) : null,
          counted ? input('qty', spec.qtyLabel || 'Qty', { type: 'number', source: item }) : null,
          priced ? input('price', spec.priceLabel || 'Price', { type: 'number', source: item }) : null),
        el('div', { class: 'line-foot' }, total, el('span', { class: 'row' },
          small('up', '↑', 'Move up', () => move(-1), i === 0), small('down', '↓', 'Move down', () => move(1), i === state.items.length - 1),
          small('copy', 'Copy', 'Duplicate', () => { state.items.splice(i + 1, 0, { ...item }); drawItems(); draw(); }),
          small('remove', 'Remove', 'Remove', () => { state.items.splice(i, 1); drawItems(); draw(); }))));
      box.addEventListener('input', () => { if (total) total.textContent = lineTotal(item); });
      return box;
    }));
  };
  const add = el('button', { class: 'button button-small', type: 'button', 'data-line': 'add', onclick: () => { state.items.push({ date: spec.dated ? iso(today) : '', description: '', qty: '1', price: '0' }); drawItems(); draw(); items.lastElementChild.querySelector('input').focus(); } }, 'Add item');

  /* logo and colour */
  const logoStatus = el('p', { class: 'status', role: 'status' });
  const logoInput = el('input', { type: 'file', accept: 'image/*,.svg', hidden: true, 'data-id': 'logo' });
  const logoRemove = el('button', { class: 'button button-small', type: 'button', onclick: () => { state.logo = ''; keep('ss.logo', ''); logoRemove.hidden = true; draw(); } }, 'Remove logo');
  logoRemove.hidden = !state.logo;
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files[0]; logoInput.value = ''; if (!file) return;
    try { state.logo = await logoFrom(file); keep('ss.logo', state.logo); logoStatus.textContent = ''; delete logoStatus.dataset.error; logoRemove.hidden = false; draw(); }
    catch (error) { logoStatus.textContent = error.message; logoStatus.dataset.error = ''; }
  });
  const custom = el('input', { type: 'color', class: 'ink-custom', value: state.accent, 'aria-label': 'Any other colour', 'data-id': 'accent' });
  const inks = el('div', { class: 'inks', role: 'group', 'aria-label': 'Colour' });
  const paintInks = () => inks.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === state.accent)));
  inks.append(...ACCENTS.map(([hex, name]) => { const b = el('button', { type: 'button', title: name, 'aria-label': name, 'data-value': hex, onclick: () => { set(state, 'accent', hex); custom.value = hex; paintInks(); } }); b.style.background = hex; return b; }), custom);
  custom.addEventListener('input', () => { set(state, 'accent', custom.value); paintInks(); });
  paintInks();

  /* the buttons above the page */
  const print = el('button', { class: 'button button-solid', type: 'button', 'data-act': 'print', onclick: () => { if (doc) window.print(); } }, 'Print or save as PDF');
  const download = el('button', { class: 'button', type: 'button', 'data-act': 'pdf', onclick: async () => {
    if (!doc) return;
    status.textContent = ''; delete status.dataset.error;
    try { save(new Blob([await pdf(doc)], { type: 'application/pdf' }), `${spec.file}-${String(state.number || '').replace(/[^\w-]+/g, '-') || 'draft'}.pdf`); }
    catch (error) { status.textContent = error.message; status.dataset.error = ''; }
  } }, 'Download PDF');
  const start = el('button', { class: 'button', type: 'button', 'data-act': 'new', onclick: () => {
    if (!window.confirm('Start a new document? The lines and the client on this one are cleared.')) return;
    const next = fresh();
    for (const key of LOOK) next[key] = state[key];
    next.number = nextNumber(state.number);
    next.items = [{ date: spec.dated ? iso(today) : '', description: '', qty: '1', price: '0' }];
    Object.assign(state, next);
    remember();
    build();
  } }, 'New document');
  const fit = el('button', { class: 'button button-small', type: 'button', 'data-act': 'fit', onclick: () => { const whole = holder.dataset.fit !== 'page'; holder.dataset.fit = whole ? 'page' : 'width'; fit.textContent = whole ? 'Zoom in' : 'Whole page'; requestAnimationFrame(measure); } }, 'Zoom in');

  const work = el('div', { class: 'doc-work' });
  const build = () => {
    const form = el('div', { class: 'doc-form', 'aria-label': 'Details' },
      part('Document', el('div', { class: 'options' },
        priced ? currencies() : null, input('title', 'Heading', { placeholder: spec.title }), input('number', `${spec.noun} number`), input('date', 'Date', { type: 'date' }),
        spec.second ? input('second', spec.second, { type: spec.secondDate ? 'date' : 'text' }) : null, spec.third ? input('third', spec.third) : null,
        choose('dates', 'Date style', [['medium', '5 Dec 2026'], ['iso', '2026-12-05'], ['dmy', '05/12/2026'], ['mdy', '12/05/2026']]))),
      part('People', el('div', { class: 'options' }, input('from', 'Your details', { rows: 4, wide: true }), spec.toLabel === null ? null : input('to', spec.toLabel || 'Bill to', { rows: 3, wide: true }))),
      part('Items', counted ? el('div', { class: 'options' }, input('qtyLabel', 'Name of the quantity column', { placeholder: spec.qtyLabel || 'Qty' })) : null, items, el('div', { class: 'row' }, add), running),
      priced ? part('Money',
        el('div', { class: 'options' }, choose('money', 'Show money as', [['sign', 'Sign'], ['code', 'Letters']]), choose('grouping', 'Number style', GROUPINGS),
          input('taxName', 'Tax name'), input('tax', 'Tax, %', { type: 'number' })),
        el('div', { class: 'options' }, pick('discountKind', 'Discount as', [['percent', 'Percent'], ['amount', 'Amount']]), input('discount', 'Discount', { type: 'number' }),
          input('extra', spec.extraLabel || 'Shipping', { type: 'number' }), spec.noPaid ? null : input('paid', 'Already paid', { type: 'number' }))) : null,
      part('Notes', el('div', { class: 'options' }, input('notes', 'Notes', { rows: 3, wide: true }), input('terms', 'Terms and payment details', { rows: 3, wide: true, placeholder: 'How and by when to pay' }))),
      part('Page and look',
        el('div', { class: 'options' }, pick('size', 'Paper', PAGE_NAMES), pick('landscape', 'Direction', [[false, 'Portrait'], [true, 'Landscape']]), pick('style', 'Style', [['clean', 'Clean'], ['band', 'Colour band'], ['ruled', 'Ruled']])),
        el('div', { class: 'field' }, el('span', {}, 'Colour'), inks),
        el('div', { class: 'field' }, el('span', {}, 'Logo'), el('div', { class: 'row' }, el('button', { class: 'button button-small', type: 'button', onclick: () => logoInput.click() }, 'Choose a logo'), logoRemove, logoInput), logoStatus)),
      el('p', { class: 'hint' }, 'Nothing is uploaded. This draft, your details and your logo are remembered in this browser only; Settings can erase them. Check what your tax rules require on this document.'));
    const preview = el('section', { class: 'box doc-preview', 'aria-label': 'Preview' },
      el('div', { class: 'row doc-actions' }, print, download, start), status, frame, el('div', { class: 'box-head' }, count, fit), pageRule);
    work.replaceChildren(form, preview);
    draw(); drawItems(); nameMoney();
  };
  root.append(work);
  build();
}
