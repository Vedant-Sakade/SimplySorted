// The translator: write once, get the same text in as many languages as you pick.
// It uses the browser's own on-device translator first. Online translation only happens when the
// person presses the online button, and it goes through this site's helper in api/translate.js.
import { tool } from './f.js';
import { el } from '../ui.js';
import { LANGUAGES, INDIAN, DEFAULT_TARGETS, language, isLanguage, guessLanguage, toLines, hasWords, joinLines, onlineRequest, ONLINE_LIMIT } from '../translate-langs.js';

const SAMPLE = `You are warmly invited to our housewarming.

Date: Saturday, 14 February
Time: 6:00 pm onwards
Place: 12 Garden Lane, Pune

Dinner will be served. Please let us know if you can join us.

With love,
Asha and Ravi`;

const base = code => String(code || '').split('-')[0].toLowerCase();
const wait = (promise, ms = 4000) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve('timeout'), ms))]);

const PROBLEMS = {
  'not-set-up': 'Online translation is not switched on for this site yet.',
  'key-refused': 'The online translation service refused the request. The site owner needs to check the key.',
  'too-long': `That is more than ${ONLINE_LIMIT} characters. Translate it in parts.`,
  'wrong-origin': 'The online helper only answers this site’s own pages.',
  unreachable: 'The online translation service could not be reached. Try again in a moment.',
};

// Finds the language of some text: the browser's detector when it is ready, otherwise the writing system.
export async function detect(text) {
  const sample = text.slice(0, 1000);
  if (typeof self.LanguageDetector === 'function') {
    try {
      const state = await wait(self.LanguageDetector.availability());
      if (state !== 'unavailable' && state !== 'timeout') {
        const made = await wait(self.LanguageDetector.create());
        if (made !== 'timeout') {
          const top = (await made.detect(sample))[0];
          made.destroy?.();
          const code = base(top?.detectedLanguage);
          if (top && top.confidence >= 0.5 && isLanguage(code)) return { code, how: 'browser' };
        }
      }
    } catch { /* fall through to the letters */ }
  }
  const guess = guessLanguage(text);
  return guess && { code: guess.code, how: guess.sure ? 'letters' : 'guess' };
}

async function mount(root) {
  const onDevice = typeof self.Translator === 'function';
  let run = 0, stalled = false;

  const text = el('textarea', { class: 'input', rows: 9, spellcheck: 'true', 'aria-label': 'Text to translate', 'data-id': 'text' });
  text.value = SAMPLE;
  const count = el('span', { class: 'hint' });
  const sourcePick = el('select', { class: 'input', 'data-id': 'source' }, el('option', { value: 'auto' }, 'Detect it for me'), ...LANGUAGES.map(l => el('option', { value: l.code }, `${l.english} (${l.own})`)));
  const found = el('p', { class: 'hint', role: 'status' });

  const chips = new Map();
  const chip = l => {
    const input = el('input', { type: 'checkbox', value: l.code, 'data-lang': l.code });
    input.checked = DEFAULT_TARGETS.includes(l.code);
    chips.set(l.code, input);
    return el('label', { class: 'lang' }, input, el('span', { lang: l.code }, l.own), el('small', {}, l.english));
  };
  const group = (label, list) => el('div', { class: 'langs', role: 'group', 'aria-label': label }, ...list.map(chip));

  const status = el('p', { class: 'status', role: 'status' });
  const results = el('div', { class: 'translations', 'aria-live': 'polite' });
  const copyAll = el('button', { class: 'button button-small', type: 'button', hidden: true, 'data-copy-all': true, onclick: async () => {
    const parts = [...results.querySelectorAll('.tr-card[data-done]')].map(c => `${c.dataset.name}\n${c.querySelector('.tr-text').textContent}`);
    try { await navigator.clipboard.writeText(parts.join('\n\n')); copyAll.textContent = 'Copied'; } catch { copyAll.textContent = 'Could not copy'; }
    setTimeout(() => { copyAll.textContent = 'Copy all'; }, 1400);
  } }, 'Copy all');

  const local = el('button', { class: 'button button-solid', type: 'button', 'data-run': 'device', disabled: !onDevice, onclick: () => go('device') }, 'Translate on this device');
  const online = el('button', { class: 'button', type: 'button', 'data-run': 'online', onclick: () => go('online') }, 'Translate online');

  const picked = () => [...chips].filter(([, input]) => input.checked).map(([code]) => code);
  const draw = () => {
    const n = text.value.replace(/\s/g, '').length;
    count.textContent = n ? `${n.toLocaleString()} characters${n > ONLINE_LIMIT ? `, over the ${ONLINE_LIMIT.toLocaleString()} the online option takes at once` : ''}` : '';
  };
  text.addEventListener('input', draw);
  draw();

  const card = (l, how) => {
    const body = el('p', { class: 'tr-text', lang: l.code, dir: l.rtl ? 'rtl' : 'ltr' });
    const note = el('span', { class: 'tr-note' }, 'Waiting');
    const copy = el('button', { class: 'button button-small', type: 'button', hidden: true, onclick: async () => {
      try { await navigator.clipboard.writeText(body.textContent); copy.textContent = 'Copied'; } catch { copy.textContent = 'Could not copy'; }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1400);
    } }, 'Copy');
    const node = el('article', { class: 'tr-card', 'data-lang': l.code, 'data-name': `${l.own} (${l.english})` },
      el('header', {}, el('h3', {}, el('span', { lang: l.code }, l.own), ' ', el('small', {}, l.english)), copy), body, note);
    return { node, body, copy,
      say: msg => { note.textContent = msg; node.removeAttribute('data-problem'); },
      fail: (msg, retry) => { note.textContent = msg; node.dataset.problem = ''; body.textContent = ''; if (retry) note.append(' ', retry); },
      done: (out, label) => { body.textContent = out; note.textContent = label; copy.hidden = false; node.dataset.done = ''; node.removeAttribute('data-problem'); copyAll.hidden = false; } };
  };

  async function source(content) {
    if (sourcePick.value !== 'auto') { found.textContent = ''; return { code: sourcePick.value, how: 'chosen' }; }
    const d = await detect(content);
    if (!d) { found.textContent = 'Could not tell the language. Choose it above.'; return null; }
    found.textContent = d.how === 'guess' ? `This looks like ${language(d.code).english}. Choose the language above if that is wrong.`
      : d.how === 'letters' ? `Written in ${language(d.code).english}, going by the letters. Choose it above if that is wrong.`
      : `Written in ${language(d.code).english}.`;
    return d;
  }

  async function viaDevice(l, from, lines, c, mine) {
    const pair = { sourceLanguage: from, targetLanguage: l.code };
    // One silent answer means the browser's translator is not responding, so the rest do not wait again.
    const state = stalled ? 'timeout' : await wait(self.Translator.availability(pair));
    if (state === 'timeout') stalled = true;
    if (state === 'unavailable' || state === 'timeout') return c.fail('This browser cannot translate this pair on its own.', retryOnline(l, c, mine));
    c.say(state === 'available' ? 'Translating on this device' : 'Getting the language ready on this device');
    const t = await self.Translator.create({ ...pair, monitor: m => m.addEventListener('downloadprogress', e => c.say(`Downloading the language, ${Math.round(e.loaded * 100)}%`)) });
    const out = [];
    for (const line of lines) { if (mine !== run) return; out.push(await t.translate(line)); }
    t.destroy?.();
    c.done(out.join('\n'), 'Translated on this device');
  }

  async function viaOnline(l, from, content, c, mine) {
    c.say('Sending to the online translator');
    const body = onlineRequest(content, l.code, from);
    const res = await fetch('/api/translate/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    let data = {};
    try { data = await res.json(); } catch { /* handled below */ }
    if (mine !== run) return;
    if (!res.ok) return c.fail(PROBLEMS[data.error] || 'The online translator could not finish that. Try again in a moment.');
    c.done(joinLines(toLines(content), data.lines), 'Translated online by Google');
  }

  // A language this browser cannot do on its own gets a one-click online try for that language alone.
  const retryOnline = (l, c, mine) => el('button', { class: 'button button-small', type: 'button', onclick: async () => {
    const content = text.value;
    try { await viaOnline(l, sourcePick.value === 'auto' ? undefined : sourcePick.value, content, c, mine); } catch (e) { c.fail(e.message); }
  } }, 'Send to the online translator');

  async function go(how) {
    const mine = ++run;
    stalled = false;
    const targets = picked();
    const content = text.value;
    status.textContent = ''; delete status.dataset.error;
    results.replaceChildren(); copyAll.hidden = true;
    const problem = !hasWords(content) ? 'Type or paste some text first.' : !targets.length ? 'Pick at least one language to translate into.' : '';
    if (problem) { status.textContent = problem; status.dataset.error = ''; return; }
    // A newer press replaces this run, so neither button is ever locked while the browser thinks.
    try {
      const from = await source(content);
      if (mine !== run) return;
      if (how === 'device' && !from) { status.textContent = 'Choose the language the text is written in, then try again.'; status.dataset.error = ''; return; }
      const cards = targets.map(code => ({ l: language(code), c: card(language(code)) }));
      results.append(...cards.map(x => x.c.node));
      const lines = toLines(content).filter(hasWords);
      const typed = sourcePick.value === 'auto' ? undefined : sourcePick.value;
      for (const { l, c } of cards) {
        if (mine !== run) return;
        if (from && from.code === l.code && from.how !== 'guess') { c.done(content, 'Already in this language'); continue; }
        try {
          if (how === 'device') await viaDevice(l, from.code, lines, c, mine);
          else await viaOnline(l, typed, content, c, mine);
        } catch (e) {
          console.warn(e);
          c.fail(e.name === 'NotAllowedError' ? 'The browser needs a click to download this language. Press the button again.' : e.message || 'That did not work.');
        }
      }
    } catch (e) { console.warn(e); status.textContent = e.message || 'That did not work.'; status.dataset.error = ''; }
  }

  const input = el('section', { class: 'box', 'aria-label': 'Input' },
    el('div', { class: 'field' },
      el('div', { class: 'box-head' }, el('span', {}, 'Your text'), el('span', { class: 'row' }, count, el('button', { class: 'button button-small', type: 'button', onclick: () => { text.value = ''; draw(); text.focus(); } }, 'Clear'))),
      text),
    el('label', { class: 'field' }, el('span', {}, 'Written in'), sourcePick, found),
    el('fieldset', { class: 'field langset' }, el('legend', {}, 'Translate into'),
      group('Indian languages', LANGUAGES.filter(l => INDIAN.has(l.code))), group('Other languages', LANGUAGES.filter(l => !INDIAN.has(l.code)))),
    el('div', { class: 'row' }, local, online),
    el('p', { class: 'hint' }, onDevice
      ? 'On this device uses your browser’s own translator. Your text stays here, and a language may download the first time you use it.'
      : 'Your browser has no translator of its own, so use the online button. Desktop Chrome can translate on this device.'),
    el('p', { class: 'hint' }, 'Online sends your text to Google Translate. Nothing is sent until you press that button.'));
  const output = el('section', { class: 'box', 'aria-label': 'Result' }, el('div', { class: 'box-head' }, el('h2', {}, 'Translations'), copyAll), status, results);
  root.append(el('div', { class: 'work' }, input, output));
}

export default [
  tool('translator', 'text', 'languages', 'Translator', 'Write once and get it in Hindi, Marathi, Gujarati and more, with the language detected for you.', {
    mount, browserOnly: true,
    keywords: 'translate language hindi marathi gujarati bengali tamil telugu invitation wedding card detect convert',
  }),
];
