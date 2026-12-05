// Calculators and everyday: dates, clocks and timers.
import { tool, area, line, num, sel, check, date, stamp, time, need, whole, fmt, lines, plural } from './f.js';
import { el } from '../ui.js';

const util = (id, icon, name, desc, more) => tool(id, 'utilities', icon, name, desc, more);
const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// A plain date is held as UTC midnight, so daylight saving never adds or drops a day.
export const day = (text, name = 'the date') => {
  const m = String(text).trim().match(/^(\d{4})-(\d\d)-(\d\d)$/);
  const d = m && new Date(Date.UTC(2000, +m[2] - 1, +m[3]));
  if (d) d.setUTCFullYear(+m[1]);
  if (!d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error(`Pick ${name}.`);
  return d;
};
const iso = d => d.toISOString().slice(0, 10);
const long = d => d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const addMonths = (d, n) => {
  const out = new Date(d); out.setUTCDate(1); out.setUTCMonth(out.getUTCMonth() + n);
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(d.getUTCDate(), last));
  return out;
};
// Whole years, months and days from a to b (a before b).
export const between = (a, b) => {
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (addMonths(a, months) > b) months--;
  return { years: Math.floor(months / 12), months: months % 12, days: Math.round((b - addMonths(a, months)) / DAY) };
};
const spoken = p => [[p.years, 'year'], [p.months, 'month'], [p.days, 'day']].filter(([n]) => n).map(([n, w]) => plural(n, w)).join(', ') || '0 days';

export const isoWeek = d => {
  const t = new Date(d); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const start = new Date(Date.UTC(2000, 0, 1)); start.setUTCFullYear(t.getUTCFullYear());
  return { year: t.getUTCFullYear(), week: Math.ceil(((t - start) / DAY + 1) / 7) };
};
export const weekStart = (year, week) => {
  const fourth = new Date(Date.UTC(year, 0, 4));
  fourth.setUTCDate(4 - ((fourth.getUTCDay() || 7) - 1) + (week - 1) * 7);
  return fourth;
};

/* time zones */
// Some browsers still list places under their old spellings.
const RENAMED = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Europe/Kiev': 'Europe/Kyiv', 'America/Godthab': 'America/Nuuk', 'Atlantic/Faeroe': 'Atlantic/Faroe' };
const current = z => RENAMED[z] || z;
export const ZONES = ['UTC', ...[...new Set([...(Intl.supportedValuesOf?.('timeZone') || []).map(current), 'Asia/Kolkata', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])].filter(z => z !== 'UTC').sort()];
const here = () => current(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
const parts = (instant, zone) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(instant).map(p => [p.type, p.value]));
export const offsetOf = (instant, zone) => {
  const p = parts(instant, zone);
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(instant / 1000) * 1000) / 60000);
};
// The moment at which clocks in `zone` read the given wall time.
export const fromZone = (wall, zone) => {
  const m = String(wall).match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?$/);
  if (!m) throw new Error('Pick a date and time.');
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  let guess = asUtc - offsetOf(asUtc, zone) * 60000;
  guess = asUtc - offsetOf(guess, zone) * 60000;
  return new Date(guess);
};
const sign = minutes => `UTC${minutes < 0 ? '−' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
const clockIn = (instant, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant);
const zoneChoices = () => ZONES.map(z => [z, z.replace(/_/g, ' ')]);
const localStamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/* moments written many ways */
export const readMoment = text => {
  const s = String(text).trim();
  if (!s || s.toLowerCase() === 'now') return new Date();
  let d;
  if (/^-?\d{1,11}(\.\d+)?$/.test(s)) d = new Date(Number(s) * 1000);
  else if (/^-?\d{12,14}$/.test(s)) d = new Date(Number(s));
  else if (/^\d{15,17}$/.test(s)) d = new Date(Number(s) / 1000);
  else d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error('That is not a date or timestamp this can read.');
  return d;
};
export const relative = (then, now) => {
  const secs = (then - now) / 1000, f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, size] of [['year', 31557600], ['month', 2629800], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(secs) >= size) return f.format(Math.round(secs / size), unit);
  return f.format(Math.round(secs), 'second');
};
export const breakdown = ms => {
  let s = Math.floor(Math.abs(ms) / 1000);
  const days = Math.floor(s / 86400); s %= 86400;
  return { days, hours: Math.floor(s / 3600), minutes: Math.floor(s % 3600 / 60), seconds: s % 60 };
};
const words = ms => { const b = breakdown(ms); return [[b.days, 'day'], [b.hours, 'hour'], [b.minutes, 'minute'], [b.seconds, 'second']].filter(([n]) => n).map(([n, w]) => plural(n, w)).join(', ') || '0 seconds'; };

/* durations typed by hand: 1:30, 1h 20m, 45s */
export const seconds = text => {
  const s = text.trim().toLowerCase();
  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 3600 + p[1] * 60; }
  const re = /(\d+(?:\.\d+)?)\s*(d|days?|h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)(?![a-z])/g;
  let total = 0, m, used = 0;
  while ((m = re.exec(s))) { total += Number(m[1]) * { d: 86400, h: 3600, m: 60, s: 1 }[m[2][0]]; used += m[0].length; }
  if (!used || s.replace(re, '').replace(/[\s,]|and/g, '')) throw new Error(`“${text.trim()}” is not a length of time. Try 1:30, 2h 15m or 45s.`);
  return total;
};
export const addDurations = text => {
  let total = 0;
  const rows = [];
  for (const line of lines(text)) {
    if (!line.trim()) continue;
    // Each line may hold several amounts joined with + or -.
    const bits = line.trim().split(/\s*([+−-])\s*/);
    let sign = 1;
    for (const bit of bits) {
      if (bit === '+') sign = 1; else if (bit === '-' || bit === '−') sign = -1;
      else if (bit) { const v = seconds(bit) * sign; total += v; rows.push([`${sign < 0 ? '−' : '+'} ${bit}`, clock(v)]); sign = 1; }
    }
  }
  if (!rows.length) throw new Error('Add at least one length of time.');
  return { total, rows };
};
export const clock = s => { const a = Math.round(Math.abs(s)); return `${s < 0 ? '−' : ''}${Math.floor(a / 3600)}:${pad(Math.floor(a % 3600 / 60))}:${pad(a % 60)}`; };

/* working days */
export const workingDays = (from, to, off, holidays) => {
  let [a, b] = from <= to ? [from, to] : [to, from];
  if ((b - a) / DAY > 40000) throw new Error('Keep the dates within about a hundred years.');
  const out = { working: 0, weekend: 0, holiday: 0, total: 0 };
  for (let t = a.getTime(); t <= b.getTime(); t += DAY) {
    const d = new Date(t);
    out.total++;
    if (off.includes(d.getUTCDay())) out.weekend++;
    else if (holidays.has(iso(d))) out.holiday++;
    else out.working++;
  }
  return out;
};
const WEEKENDS = { 'sat-sun': [6, 0], sun: [0], 'fri-sat': [5, 6], none: [] };
const holidaySet = text => new Set(lines(text).map(l => l.trim().slice(0, 10)).filter(Boolean).map(l => iso(day(l, `a valid holiday date instead of “${l}”`))));

/* live pieces */
const beep = () => {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  const audio = beep.context ||= new Context();
  audio.resume();
  for (let i = 0; i < 3; i++) {
    const tone = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + i * .35;
    tone.frequency.value = 880; gain.gain.setValueAtTime(.001, at); gain.gain.exponentialRampToValueAtTime(.3, at + .02); gain.gain.exponentialRampToValueAtTime(.001, at + .25);
    tone.connect(gain).connect(audio.destination); tone.start(at); tone.stop(at + .27);
  }
};
const button = (text, onclick, solid, id) => el('button', { class: `button${solid ? ' button-solid' : ''}`, type: 'button', onclick, 'data-act': id }, text);
// Keeps the tab title showing the time left, and puts it back afterwards.
const title = document => { const original = document.title; return text => { document.title = text ? `${text} · ${original}` : original; }; };

function countdownTo(root) {
  const name = el('input', { class: 'input', value: 'New Year', 'data-id': 'name' });
  const next = new Date(new Date().getFullYear() + 1, 0, 1);
  const when = el('input', { class: 'input', type: 'datetime-local', value: localStamp(next), 'data-id': 'when' });
  const big = el('div', { class: 'big-clock', 'data-headline': true }), sub = el('p', { class: 'hint center' });
  const draw = () => {
    const target = new Date(when.value);
    if (Number.isNaN(target.getTime())) { big.textContent = '—'; sub.textContent = 'Pick a date and time.'; return; }
    const left = target - Date.now(), b = breakdown(left);
    big.textContent = `${b.days}d ${pad(b.hours)}:${pad(b.minutes)}:${pad(b.seconds)}`;
    sub.textContent = `${left >= 0 ? 'until' : 'since'} ${name.value.trim() || 'the moment'}, ${target.toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' })}`;
  };
  name.addEventListener('input', draw); when.addEventListener('input', draw);
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, el('div', { class: 'options' }, el('label', { class: 'field' }, el('span', {}, 'What are you waiting for?'), name), el('label', { class: 'field' }, el('span', {}, 'Date and time'), when))), el('section', { class: 'box' }, big, sub)));
  draw(); setInterval(draw, 500);
}

function stopwatch(root) {
  let from = 0, kept = 0, running = false, frame;
  const laps = [], rows = el('tbody'), big = el('div', { class: 'big-clock', 'data-headline': true, role: 'timer' });
  const elapsed = () => kept + (running ? performance.now() - from : 0);
  const text = ms => `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(Math.floor(ms / 10) % 100)}`;
  const draw = () => { big.textContent = text(elapsed()); if (running) frame = requestAnimationFrame(draw); };
  const start = button('Start', () => { if (running) { kept = elapsed(); running = false; cancelAnimationFrame(frame); } else { from = performance.now(); running = true; } start.textContent = running ? 'Pause' : 'Resume'; draw(); }, true, 'start');
  const lap = button('Lap', () => { if (!elapsed()) return; const now = elapsed(); laps.push(now); rows.prepend(el('tr', {}, el('td', {}, String(laps.length)), el('td', {}, text(now - (laps.at(-2) || 0))), el('td', {}, text(now)))); }, false, 'lap');
  const reset = button('Reset', () => { running = false; cancelAnimationFrame(frame); kept = 0; laps.length = 0; rows.replaceChildren(); start.textContent = 'Start'; draw(); }, false, 'reset');
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, big, el('div', { class: 'row center' }, start, lap, reset)), el('section', { class: 'box' }, el('h2', {}, 'Laps'), el('div', { class: 'scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, el('th', {}, 'Lap'), el('th', {}, 'Lap time'), el('th', {}, 'Total'))), rows)))));
  draw();
}

// One countdown engine, used by the timer and the pomodoro. Time comes from the clock, so a sleeping tab stays right.
function engine(onTick, onDone) {
  let end = 0, left = 0, handle;
  const tick = () => { const now = Math.max(0, end - Date.now()); onTick(now); if (!now) { clearInterval(handle); handle = 0; left = 0; onDone(); } };
  return {
    get running() { return !!handle; },
    set(ms) { clearInterval(handle); handle = 0; left = ms; onTick(ms); },
    start() { if (handle || !left) return; end = Date.now() + left; handle = setInterval(tick, 200); tick(); },
    pause() { if (!handle) return; clearInterval(handle); handle = 0; left = Math.max(0, end - Date.now()); },
  };
}
const mmss = ms => { const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
const small = (label, value, id, max) => { const input = el('input', { class: 'input', type: 'number', min: 0, max, value, 'data-id': id }); return { input, node: el('label', { class: 'field' }, el('span', {}, label), input), get: () => Math.min(max, Math.max(0, Math.floor(Number(input.value) || 0))) }; };

function timer(root) {
  const h = small('Hours', 0, 'h', 99), m = small('Minutes', 5, 'm', 59), s = small('Seconds', 0, 's', 59);
  const big = el('div', { class: 'big-clock', 'data-headline': true, role: 'timer' }), said = el('p', { class: 'hint center', role: 'status' }), mark = title(document);
  let fresh = true;
  const run = engine(ms => { big.textContent = mmss(ms); mark(run?.running ? mmss(ms) : ''); }, () => { said.textContent = 'Time is up.'; start.textContent = 'Start'; fresh = true; mark('Time is up'); beep(); });
  const load = () => { fresh = true; said.textContent = ''; mark(''); start.textContent = 'Start'; run.set((h.get() * 3600 + m.get() * 60 + s.get()) * 1000); };
  const start = button('Start', () => {
    if (run.running) { run.pause(); start.textContent = 'Resume'; return; }
    if (fresh) load();
    fresh = false; said.textContent = ''; run.start(); if (run.running) start.textContent = 'Pause';
  }, true, 'start');
  for (const f of [h, m, s]) f.input.addEventListener('input', load);
  const preset = n => button(`${n} min`, () => { h.input.value = 0; m.input.value = n; s.input.value = 0; load(); }, false);
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, el('div', { class: 'options' }, h.node, m.node, s.node), el('div', { class: 'row' }, ...[1, 3, 5, 10, 25].map(preset))), el('section', { class: 'box' }, big, said, el('div', { class: 'row center' }, start, button('Reset', load, false, 'reset')), el('p', { class: 'hint center' }, 'Keep this tab open. The sound needs your device’s volume to be up.'))));
  load();
}

function pomodoro(root) {
  const work = small('Focus, minutes', 25, 'work', 180), rest = small('Short break', 5, 'rest', 60), long = small('Long break', 15, 'long', 90), every = small('Long break after', 4, 'every', 12);
  const big = el('div', { class: 'big-clock', 'data-headline': true, role: 'timer' }), phase = el('p', { class: 'center', role: 'status' }), count = el('p', { class: 'hint center' }), mark = title(document);
  let kind = 'work', done = 0;
  const run = engine(ms => { big.textContent = mmss(ms); mark(run?.running ? mmss(ms) : ''); }, () => {
    if (kind === 'work') { done++; kind = done % Math.max(1, every.get()) === 0 ? 'long' : 'rest'; } else kind = 'work';
    beep(); load(); run.start(); start.textContent = 'Pause';
  });
  const label = { work: 'Focus', rest: 'Short break', long: 'Long break' };
  function load() {
    const minutes = Math.max(1, { work, rest, long }[kind].get());
    phase.textContent = label[kind]; count.textContent = `${plural(done, 'focus session')} finished`;
    run.set(minutes * 60000); start.textContent = 'Start'; mark('');
  }
  const start = button('Start', () => { if (run.running) { run.pause(); start.textContent = 'Resume'; } else { run.start(); start.textContent = 'Pause'; } }, true, 'start');
  for (const f of [work, rest, long]) f.input.addEventListener('input', load);
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, el('div', { class: 'options' }, work.node, rest.node, long.node, every.node)), el('section', { class: 'box' }, phase, big, count, el('div', { class: 'row center' }, start,
    button('Skip', () => { kind = kind === 'work' ? 'rest' : 'work'; load(); }, false, 'skip'), button('Start over', () => { done = 0; kind = 'work'; load(); }, false, 'reset')))));
  load();
}

function worldClock(root) {
  const KEY = 'ss.zones';
  let zones; try { zones = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!Array.isArray(zones) || !zones.every(z => ZONES.includes(z))) zones = [...new Set([here(), 'UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])].filter(z => ZONES.includes(z));
  const at = el('input', { class: 'input', type: 'datetime-local', 'data-id': 'at' });
  const from = el('select', { class: 'input', 'data-id': 'from' }, ...zoneChoices().map(([v, t]) => el('option', { value: v }, t)));
  from.value = ZONES.includes(here()) ? here() : 'UTC';
  const add = el('select', { class: 'input', 'data-id': 'add' }, el('option', { value: '' }, 'Choose a place'), ...zoneChoices().map(([v, t]) => el('option', { value: v }, t)));
  const body = el('tbody');
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(zones)); } catch {} };
  let cells = [];
  const moment = () => at.value ? fromZone(at.value, from.value) : new Date();
  const tick = () => { const now = moment(); for (const c of cells) { c.time.textContent = clockIn(now, c.zone); c.off.textContent = sign(offsetOf(now.getTime(), c.zone)); } };
  const draw = () => {
    cells = zones.map(zone => ({ zone, time: el('td'), off: el('td') }));
    body.replaceChildren(...cells.map(c => el('tr', {}, el('th', {}, c.zone.replace(/_/g, ' ')), c.time, c.off, el('td', {}, el('button', { class: 'icon-button icon-button-small', type: 'button', 'aria-label': `Remove ${c.zone}`, onclick: () => { zones = zones.filter(z => z !== c.zone); keep(); draw(); } }, '×')))));
    tick();
  };
  add.addEventListener('change', () => { if (add.value && !zones.includes(add.value)) { zones.push(add.value); keep(); draw(); } add.value = ''; });
  at.addEventListener('input', tick); from.addEventListener('change', tick);
  root.append(el('div', { class: 'work stack' }, el('section', { class: 'box' }, el('div', { class: 'options' }, el('label', { class: 'field' }, el('span', {}, 'A date and time (empty means now)'), at), el('label', { class: 'field' }, el('span', {}, 'which is in'), from), el('label', { class: 'field' }, el('span', {}, 'Add a place'), add))), el('section', { class: 'box' }, el('div', { class: 'scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, ...['Place', 'Time', 'Offset', ''].map(h => el('th', {}, h)))), body)))));
  draw(); setInterval(tick, 1000);
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export default [
  util('unix-timestamp', 'clock', 'Unix timestamp converter', 'Turn timestamps into readable dates and back.', {
    fields: [line('value', 'Timestamp or date (empty means now)', '1767225600', { wide: true, mono: true })],
    run: ({ value }) => { const d = readMoment(value); return { rows: [['Seconds', Math.floor(d / 1000)], ['Milliseconds', d.getTime()], ['UTC', d.toUTCString()], ['Your time', d.toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'long' })], ['ISO 8601', d.toISOString()], ['From now', relative(d, Date.now())]] }; },
  }),
  util('time-calculator', 'timer', 'Time calculator', 'Total up stretches of time, or take one away from another.', {
    fields: [area('text', 'Lengths of time, one or more per line', '7:45\n8h 10m\n6:30 - 45m\n+ 90s', { rows: 8 })],
    run: ({ text }) => { const { total, rows } = addDurations(text); return { headline: [clock(total), 'hours : minutes : seconds'], rows: [['In hours', fmt(total / 3600, 4)], ['In minutes', fmt(total / 60, 2)], ['In seconds', fmt(total, 2)]], table: { head: ['Entry', 'Amount'], rows, name: 'time.csv' } }; },
    help: 'Write 1:30 for one hour thirty, or use d, h, m and s.',
  }),
  util('date-difference', 'calendar-range', 'Date difference', 'Count the days, weeks and months between two dates.', {
    fields: [date('from', 'From', '2026-01-01'), date('to', 'To', today), check('inclusive', 'Count both end days')],
    run: v => { const [a, b] = [day(v.from, 'the first date'), day(v.to, 'the second date')].sort((x, y) => x - y); const end = v.inclusive ? new Date(+b + DAY) : b; const days = Math.round((end - a) / DAY); return { headline: [plural(days, 'day'), spoken(between(a, end))], rows: [['Weeks', `${Math.floor(days / 7)} weeks and ${plural(days % 7, 'day')}`], ['Months', fmt(days / 30.436875, 1)], ['Hours', fmt(days * 24)], ['From', long(a)], ['To', long(b)]] }; },
  }),
  util('timezone-converter', 'globe', 'Time zone converter', 'Find what a time in one place is in another.', {
    fields: [stamp('when', 'Date and time'), sel('from', 'In', zoneChoices(), 'Asia/Kolkata'), sel('to', 'Show it in', zoneChoices(), 'America/New_York')],
    run: v => { const t = fromZone(v.when, v.from), a = offsetOf(t.getTime(), v.from), b = offsetOf(t.getTime(), v.to), gap = (b - a) / 60; return { headline: [clockIn(t, v.to), v.to.replace(/_/g, ' ')], rows: [[v.from.replace(/_/g, ' '), `${clockIn(t, v.from)} (${sign(a)})`], [v.to.replace(/_/g, ' '), `${clockIn(t, v.to)} (${sign(b)})`], ['Difference', gap ? `${plural(Math.abs(gap), 'hour')} ${gap > 0 ? 'ahead' : 'behind'}` : 'Same time'], ['UTC', t.toISOString().replace('.000', '')]] }; },
  }),
  util('world-clock', 'earth', 'World clock', 'Watch the time in several places, or plan a meeting across them.', { mount: worldClock }),
  util('week-number', 'calendar-days', 'Week number', 'The ISO week of any date, and where the week begins and ends.', {
    fields: [date('date', 'Date', today)],
    run: v => { const d = day(v.date), w = isoWeek(d), start = weekStart(w.year, w.week), yearStart = day(`${d.getUTCFullYear()}-01-01`), yearDay = Math.round((d - yearStart) / DAY) + 1; return { headline: [`Week ${w.week}`, `of ${w.year}`], rows: [['ISO form', `${w.year}-W${pad(w.week)}-${d.getUTCDay() || 7}`], ['Week begins', long(start)], ['Week ends', long(new Date(+start + 6 * DAY))], ['Day of the year', yearDay], ['Weekday', WEEKDAYS[d.getUTCDay()]], ['Weeks in this year', isoWeek(day(`${w.year}-12-28`)).week]] }; },
  }),
  util('iso-8601-formatter', 'calendar-clock', 'ISO 8601 formatter', 'Write a moment in the standard date formats.', {
    fields: [line('value', 'Date, time or timestamp (empty means now)', '2026-03-14T09:26:53Z', { wide: true, mono: true })],
    run: ({ value }) => { const d = readMoment(value), off = -d.getTimezoneOffset(), local = new Date(+d + off * 60000).toISOString().slice(0, 19), w = isoWeek(day(local.slice(0, 10))); return { rows: [['UTC', d.toISOString()], ['UTC without fractions', d.toISOString().replace(/\.\d+/, '')], ['With your offset', `${local}${sign(off).slice(3).replace('−', '-')}`], ['Date', local.slice(0, 10)], ['Time', local.slice(11)], ['Week date', `${w.year}-W${pad(w.week)}-${day(local.slice(0, 10)).getUTCDay() || 7}`], ['Day of year', `${local.slice(0, 4)}-${String(Math.round((day(local.slice(0, 10)) - day(`${local.slice(0, 4)}-01-01`)) / DAY) + 1).padStart(3, '0')}`], ['Compact', d.toISOString().replace(/[-:]|\.\d+/g, '')], ['Email style (RFC 5322)', d.toUTCString()]] }; },
  }),
  util('relative-time', 'history', 'Relative time', 'Say how long ago, or how far off, a moment is.', {
    fields: [line('value', 'Date, time or timestamp', '2026-01-01T00:00:00Z', { wide: true }), line('against', 'Compared with (empty means now)', '', { wide: true })],
    run: v => { const a = readMoment(v.value), b = readMoment(v.against); return { headline: [relative(a, b), a.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })], rows: [['Exact gap', words(a - b)], ['Seconds', fmt(Math.round((a - b) / 1000))]] }; },
  }),
  util('countdown-timer', 'hourglass', 'Countdown to a date', 'A live countdown to an event.', { mount: countdownTo }),
  util('duration-calculator', 'between-horizontal-start', 'Duration calculator', 'The length of time between two moments.', {
    fields: [stamp('from', 'Start'), stamp('to', 'End', () => { const d = new Date(Date.now() + 2 * DAY); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T17:45`; }), num('breaks', 'Breaks to take off, minutes', 0)],
    run: v => { const a = new Date(v.from), b = new Date(v.to); if (Number.isNaN(+a) || Number.isNaN(+b)) throw new Error('Pick both moments.'); need(v.breaks, 'the breaks'); const raw = b - a, ms = Math.sign(raw || 1) * Math.max(0, Math.abs(raw) - v.breaks * 60000); return { headline: [words(ms), raw < 0 ? 'The end is before the start' : 'between the two'], rows: [['Hours', fmt(Math.abs(ms) / 3600000, 3)], ['Minutes', fmt(Math.abs(ms) / 60000, 1)], ['Clock form', clock(Math.abs(ms) / 1000)]] }; },
  }),
  util('working-days', 'briefcase', 'Working days calculator', 'Count business days, leaving out weekends and holidays.', {
    fields: [date('from', 'First day', '2026-01-01'), date('to', 'Last day', '2026-01-31'), sel('weekend', 'Weekend', [['sat-sun', 'Saturday and Sunday'], ['sun', 'Sunday only'], ['fri-sat', 'Friday and Saturday'], ['none', 'No days off']]), area('holidays', 'Holidays, one date per line (YYYY-MM-DD)', '2026-01-26', { rows: 4 })],
    run: v => { const r = workingDays(day(v.from, 'the first day'), day(v.to, 'the last day'), WEEKENDS[v.weekend], holidaySet(v.holidays)); return { headline: [plural(r.working, 'working day'), 'counting both end days'], rows: [['All days', r.total], ['Weekend days', r.weekend], ['Holidays on working days', r.holiday]] }; },
  }),
  util('add-days', 'calendar-plus', 'Add or subtract days', 'Find the date a number of days, weeks or months away.', {
    fields: [date('date', 'Starting date', today), sel('way', 'Direction', [['1', 'Add'], ['-1', 'Subtract']]), num('amount', 'Amount', 90), sel('unit', 'Unit', [['d', 'Days'], ['w', 'Weeks'], ['m', 'Months'], ['y', 'Years'], ['b', 'Working days (Monday to Friday)']])],
    run: v => { const d = day(v.date), n = whole(v.amount, 'the amount', 0, 100000) * Number(v.way); let out; if (v.unit === 'd') out = new Date(+d + n * DAY); else if (v.unit === 'w') out = new Date(+d + n * 7 * DAY); else if (v.unit === 'm') out = addMonths(d, n); else if (v.unit === 'y') out = addMonths(d, n * 12); else { out = new Date(d); for (let left = Math.abs(n); left > 0;) { out = new Date(+out + Math.sign(n) * DAY); if (out.getUTCDay() % 6) left--; } } if (Number.isNaN(+out) || out.getUTCFullYear() > 9999 || out.getUTCFullYear() < 1) throw new Error('That lands outside the calendar.'); return { headline: [long(out), iso(out)], rows: [['Days from the start', fmt(Math.round((out - d) / DAY))]] }; },
  }),
  util('stopwatch', 'timer', 'Stopwatch', 'Time something, with laps.', { mount: stopwatch }),
  util('timer', 'alarm-clock', 'Timer', 'Count down from any length of time and ring at zero.', { mount: timer }),
  util('pomodoro-timer', 'alarm-clock-check', 'Pomodoro timer', 'Focus sessions with short and long breaks.', { mount: pomodoro }),
  util('age-calculator', 'cake', 'Age calculator', 'How old someone is today, and how long until they turn a year older.', {
    fields: [date('born', 'Date of birth', '2000-06-15'), date('on', 'Age on', today)],
    run: v => {
      const a = day(v.born, 'the date of birth'), b = day(v.on, 'the date to measure on');
      if (b < a) throw new Error('That date is before the date of birth.');
      const p = between(a, b), days = Math.round((b - a) / DAY);
      let k = p.years, next = addMonths(a, k * 12); if (next < b) next = addMonths(a, ++k * 12);
      return { headline: [plural(p.years, 'year'), spoken(p)], rows: [['Total months', fmt(p.years * 12 + p.months)], ['Total weeks', fmt(Math.floor(days / 7))], ['Total days', fmt(days)], ['Born on a', WEEKDAYS[a.getUTCDay()]], ['Next birthday', next.getTime() === b.getTime() ? 'Today. Happy birthday!' : `${long(next)}, in ${plural(Math.round((next - b) / DAY), 'day')}`]] };
    },
  }),
];
