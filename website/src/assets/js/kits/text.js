import { tool, textTool, area, line, num, sel, check, lines, plural, pick, shuffle, randomBelow } from './f.js';
import { lib } from './lib.js';
import { lineDiff } from './diff.js';

const SAMPLE = `Simply Sorted keeps small jobs small.
Drop in some writing and see what happens.
Write to hello@example.com or visit https://example.com/help today!
#tidy @friend 42 items, 3.5 hours.`;
const LIST = `banana\napple\ncherry\napple\n\nBanana`;

// The home page drop box offers these for a text file; the rest are a click away.
const OFFERED = new Set(['text-analyzer', 'word-counter', 'text-cleaner', 'remove-duplicate-lines', 'sort-lines', 'find-replace', 'case-converter', 'extract-urls', 'extract-emails', 'markdown-preview', 'markdown-to-html']);
const text = (id, icon, name, desc, sample, run, more) => textTool(id, 'text', icon, name, desc, sample, run, { accept: OFFERED.has(id) ? '.txt,.md,.markdown,text/plain,text/markdown' : null, ...more });

/* counting */
export const words = s => s.match(/[\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*/gu) || [];
const characters = s => { const seg = new Intl.Segmenter(); let n = 0; for (const _ of seg.segment(s)) n++; return n; };
const sentences = s => s.replace(/\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr)\./g, '$&\u0000').split(/(?<=[.!?…。！？])(?!\u0000)["'”’)\]]*(?:\s+|$)|\n\s*\n/).filter(p => /[\p{L}\p{N}]/u.test(p || ''));
const paragraphs = s => s.split(/\n\s*\n/).filter(p => p.trim());
const minutes = (count, speed) => { const secs = Math.round(count / speed * 60); return secs < 60 ? `${secs} sec` : `${Math.floor(secs / 60)} min ${secs % 60} sec`; };
const frequency = (list, top) => {
  const seen = new Map();
  for (const w of list) seen.set(w, (seen.get(w) || 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top);
};
const COMMON = new Set('the a an and or but of to in on at for with is are was were be been it its this that these those as by from i you he she they we not no so if then than too very can will just do does did have has had my your our their his her them me us'.split(' '));

/* cases */
const parts = s => s.normalize('NFC')
  .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const SMALL = new Set('a an and as at but by for in nor of on or per the to vs via'.split(' '));
export const cases = {
  upper: s => s.toUpperCase(),
  lower: s => s.toLowerCase(),
  title: s => s.toLowerCase().split('\n').map(l => {
    const all = [...l.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)];
    let out = l;
    all.forEach((m, i) => { if (i === 0 || i === all.length - 1 || !SMALL.has(m[0])) out = out.slice(0, m.index) + m[0].charAt(0).toUpperCase() + out.slice(m.index + 1); });
    return out;
  }).join('\n'),
  sentence: s => s.toLowerCase().replace(/(^\s*|[.!?…]\s+|\n\s*)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, 'I'),
  camel: s => lines(s).map(l => parts(l).map((w, i) => i ? cap(w) : w.toLowerCase()).join('')).join('\n'),
  pascal: s => lines(s).map(l => parts(l).map(cap).join('')).join('\n'),
  snake: s => lines(s).map(l => parts(l).join('_').toLowerCase()).join('\n'),
  kebab: s => lines(s).map(l => parts(l).join('-').toLowerCase()).join('\n'),
  constant: s => lines(s).map(l => parts(l).join('_').toUpperCase()).join('\n'),
  dot: s => lines(s).map(l => parts(l).join('.').toLowerCase()).join('\n'),
  path: s => lines(s).map(l => parts(l).join('/').toLowerCase()).join('\n'),
};
const caseTool = (id, icon, name, desc, key) => text(id, icon, name, desc, 'the quick brown fox\nHTTP response code\nmySQL server_name', cases[key], { label: 'Text' });

export const slug = (s, mark = '-') => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/&/g, ' and ').replace(/['’]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, mark).replace(new RegExp(`^\\${mark}+|\\${mark}+$`, 'g'), '');

/* pulling things out of text */
const found = (list, { unique = true, sort = false } = {}, what) => {
  let out = unique ? [...new Set(list)] : list;
  if (sort) out = [...out].sort((a, b) => a.localeCompare(b));
  return { rows: [['Found', plural(out.length, what)]], text: out.join('\n'), name: `${what}s.txt` };
};
const finder = (id, icon, name, desc, what, match, sample = SAMPLE) => text(id, icon, name, desc, sample,
  (s, v) => found(match(s), v, what), { fields: [check('unique', 'Remove repeats', true), check('sort', 'Sort A to Z')] });
export const find = {
  urls: s => (s.match(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`]+/gi) || []).map(u => {
    let out = u.replace(/[.,;:!?]+$/, '');
    while (/[)\]}]$/.test(out)) { const close = out.at(-1), open = { ')': '(', ']': '[', '}': '{' }[close]; if (out.split(open).length >= out.split(close).length) break; out = out.slice(0, -1).replace(/[.,;:!?]+$/, ''); }
    return out;
  }),
  emails: s => s.match(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu) || [],
  hashtags: s => [...s.matchAll(/(?<![\p{L}\p{N}&/#])#([\p{L}\p{M}\p{N}_]*\p{L}[\p{L}\p{M}\p{N}_]*)/gu)].map(m => '#' + m[1]),
  mentions: s => [...s.matchAll(/(?<![\p{L}\p{N}_.@/])@([A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)/gu)].map(m => '@' + m[1]),
  numbers: s => s.match(/(?<![\p{L}\p{N}])-?\d+(?:,\d{3})*(?:\.\d+)?/gu) || [],
  phones: s => (s.match(/(?<![\w.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,5}\)[ .-]?)?\d{2,6}(?:[ .-]?\d{2,6}){1,4}(?![\w])/g) || [])
    .filter(p => { const d = p.replace(/\D/g, ''); return d.length >= 7 && d.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(p) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(p); }),
};

/* Markdown */
const marked = async md => (await lib('marked')).parse(md, { gfm: true, async: false });
const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const page = (body, title = 'Document') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1a1f1b;overflow-wrap:anywhere}pre{background:#f1f3ee;padding:.8rem;overflow:auto;border-radius:8px}code{font-family:ui-monospace,monospace;font-size:.92em}table{border-collapse:collapse}td,th{border:1px solid #ccd;padding:.3rem .6rem}blockquote{border-left:3px solid #ccd;margin-left:0;padding-left:1rem;color:#555}img{max-width:100%}</style></head><body>
${body}</body></html>`;
const MD = `# Trip notes\n\nA **short** list with a [link](https://example.com).\n\n## To pack\n\n- Charger\n- Notebook\n\n| Day | Plan |\n| --- | ---- |\n| 1 | Walk |\n\n\`\`\`js\nconsole.log('hi');\n\`\`\``;

// Skips fenced code so "# comment" inside it is not read as a heading.
const outsideFences = md => { let fence = null; return lines(md).map(l => { const m = l.match(/^\s*(```+|~~~+)/); if (m) { if (!fence) fence = m[1][0]; else if (m[1][0] === fence) fence = null; return null; } return fence ? null : l; }); };
export function toc(md, { max = 6, numbered = false } = {}) {
  const used = new Map(), heads = [];
  for (const l of outsideFences(md)) {
    const m = l?.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (!m) continue;
    const label = m[2].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]|(?<!\w)_|_(?!\w)/g, '');
    const base = label.toLowerCase().trim().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replace(/ /g, '-');
    const n = used.get(base) || 0; used.set(base, n + 1);
    if (m[1].length <= max) heads.push({ depth: m[1].length, label, id: n ? `${base}-${n}` : base });
  }
  const top = Math.min(...heads.map(h => h.depth));
  return heads.map(h => `${'  '.repeat(h.depth - top)}${numbered ? '1.' : '-'} [${h.label}](#${h.id})`).join('\n');
}
export function formatMarkdown(md) {
  const out = []; let fence = null;
  for (let l of lines(md)) {
    const m = l.match(/^\s*(```+|~~~+)/);
    if (fence) { out.push(l); if (m && m[1][0] === fence) fence = null; continue; }
    if (m) { fence = m[1][0]; if (/^#{1,6}\s/.test(out.at(-1) || '')) out.push(''); out.push(l.trimEnd()); continue; }
    if (/^( {4}|\t)/.test(l) && !/^\s*([-*+]|\d+[.)])\s/.test(l)) { out.push(l); continue; }
    const hard = / {2,}$/.test(l);
    l = l.trimEnd().replace(/^(#{1,6})[ \t]*(?=[^#\s])/, '$1 ').replace(/^(#{1,6}\s+.*?)\s+#+$/, '$1').replace(/^(\s*)[*+]\s+(?=\S)/, '$1- ').replace(/^(\s*)(\d+)[.)]\s+/, '$1$2. ');
    if (/^#{1,6}\s/.test(l) && out.length && out.at(-1) !== '') out.push('');
    if (l === '' && out.at(-1) === '') continue;
    if (/^#{1,6}\s/.test(out.at(-1) || '') && l !== '') out.push('');
    out.push(hard && l ? `${l}  ` : l);
  }
  while (out[0] === '') out.shift();
  while (out.at(-1) === '') out.pop();
  return out.join('\n') + '\n';
}
export function links(md) {
  const refs = new Map();
  const clean = outsideFences(md).filter(l => l !== null).join('\n').replace(/`[^`\n]*`/g, '');
  for (const m of clean.matchAll(/^\s*\[([^\]]+)\]:\s*<?([^\s>]+)>?.*$/gm)) refs.set(m[1].toLowerCase(), m[2]);
  const rows = [];
  for (const m of clean.matchAll(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\](?:\(\s*<?([^\s)>]*(?:\([^\s)]*\))?)>?(?:\s+["'][^)]*)?\)|\[([^\]]*)\])/g)) {
    const url = m[3] ?? refs.get((m[4] || m[2]).toLowerCase());
    if (url) rows.push([m[1] ? 'Image' : 'Link', m[2], url]);
  }
  for (const m of clean.matchAll(/<((?:https?|mailto):[^>\s]+)>/g)) rows.push(['Link', m[1], m[1]]);
  return rows;
}

/* fancy letters */
const range = (from, to) => Array.from({ length: to.charCodeAt(0) - from.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(from.charCodeAt(0) + i));
const UP = range('A', 'Z'), LOW = range('a', 'z'), DIG = range('0', '9');
const block = (upper, lower, digit, odd = {}) => {
  const map = {};
  UP.forEach((c, i) => { if (upper) map[c] = String.fromCodePoint(upper + i); });
  LOW.forEach((c, i) => { if (lower) map[c] = String.fromCodePoint(lower + i); });
  DIG.forEach((c, i) => { if (digit) map[c] = String.fromCodePoint(digit + i); });
  return Object.assign(map, odd);
};
const listed = (from, to) => { const t = [...to]; return Object.fromEntries([...from].map((c, i) => [c, t[i]])); };
export const styles = {
  'Bold serif': block(0x1D400, 0x1D41A, 0x1D7CE),
  'Bold': block(0x1D5D4, 0x1D5EE, 0x1D7EC),
  'Italic serif': block(0x1D434, 0x1D44E, 0, { h: 'ℎ' }),
  'Italic': block(0x1D608, 0x1D622, 0),
  'Bold italic': block(0x1D63C, 0x1D656, 0x1D7EC),
  'Cursive': block(0x1D49C, 0x1D4B6, 0, { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }),
  'Bold cursive': block(0x1D4D0, 0x1D4EA, 0),
  'Gothic': block(0x1D504, 0x1D51E, 0, { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }),
  'Bold gothic': block(0x1D56C, 0x1D586, 0),
  'Double struck': block(0x1D538, 0x1D552, 0x1D7D8, { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }),
  'Sans': block(0x1D5A0, 0x1D5BA, 0x1D7E2),
  'Typewriter': block(0x1D670, 0x1D68A, 0x1D7F6),
  'Wide': block(0xFF21, 0xFF41, 0xFF10, { ' ': '　' }),
  'Bubbles': block(0x24B6, 0x24D0, 0, { ...listed('123456789', '①②③④⑤⑥⑦⑧⑨'), 0: '⓪' }),
  'Dark bubbles': { ...block(0x1F150, 0, 0), ...Object.fromEntries(LOW.map((c, i) => [c, String.fromCodePoint(0x1F150 + i)])), ...listed('123456789', '❶❷❸❹❺❻❼❽❾'), 0: '⓿' },
  'Squares': { ...block(0x1F130, 0, 0), ...Object.fromEntries(LOW.map((c, i) => [c, String.fromCodePoint(0x1F130 + i)])) },
  'Small capitals': listed('abcdefghijklmnopqrstuvwxyz', 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡxʏᴢ'),
};
const FLIP = listed(`abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'"!?()[]{}<>&_;`, `ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆꓷƎℲ⅁HIſꓘ˥WNOԀῸꓤS⊥∩ΛMX⅄Z0ƖᘔƐㄣϛ9ㄥ86˙',„¡¿)(][}{><⅋‾؛`);
export const style = (s, map) => [...s].map(c => map[c] ?? c).join('');
export const upsideDown = s => lines(s).reverse().map(l => [...l].reverse().map(c => FLIP[c] ?? c).join('')).join('\n');
export const strike = (s, mark = '̶') => [...s].map(c => c === '\n' ? c : c + mark).join('');
let backwards;
export const plain = s => {
  backwards ||= new Map([...Object.values(styles), FLIP].flatMap(m => Object.entries(m).filter(([a, b]) => b !== a && b.codePointAt(0) > 127).map(([a, b]) => [b, a])));
  // Dark bubbles and squares have one shape for both cases; read them as small letters.
  for (let i = 0; i < 26; i++) { backwards.set(String.fromCodePoint(0x1F150 + i), LOW[i]); backwards.set(String.fromCodePoint(0x1F130 + i), LOW[i]); }
  return [...s.replace(/[̵-̸̲̳]/g, '')].map(c => backwards.get(c) ?? c.normalize('NFKC')).join('');
};
const styled = (id, icon, name, desc, names) => text(id, icon, name, desc, 'Simply Sorted 2026', s => names.length === 1
  ? style(s, styles[names[0]])
  : { copies: names.map(n => [n, style(s, styles[n])]), name: `${id}.txt` }, { label: 'Your text', prose: true });

const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
const loremSentence = () => { const n = 6 + randomBelow(10); const w = Array.from({ length: n }, () => pick(LOREM)); if (n > 9) w[3 + randomBelow(3)] += ','; return cap(w[0]) + ' ' + w.slice(1).join(' ') + '.'; };

export default [
  tool('markdown-editor', 'text', 'file-pen', 'Markdown editor', 'Write Markdown on one side and read the page on the other.', {
    accept: '.md,.markdown,.txt', fields: [area('text', 'Markdown', MD, { rows: 18 })], fileName: 'document.md', resultTitle: 'Preview',
    run: async ({ text: s }) => { const html = page(await marked(s)); return { html, files: [{ name: 'document.md', blob: new Blob([s], { type: 'text/markdown' }) }, { name: 'document.html', blob: new Blob([html], { type: 'text/html' }) }] }; },
  }),
  text('markdown-preview', 'eye', 'Markdown preview', 'See how a Markdown file reads as a formatted page.', MD, async s => ({ html: page(await marked(s)) }), { label: 'Markdown', resultTitle: 'Preview' }),
  tool('latex-editor', 'text', 'sigma', 'LaTeX equation editor', 'Type an equation in LaTeX and see it set, then copy the MathML.', {
    fields: [area('text', 'Equation', '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}', { rows: 6 }), check('display', 'Large, centred style', true)],
    resultTitle: 'Equation',
    run: async ({ text: s, display }) => {
      const katex = await lib('katex');
      let mathml;
      try { mathml = katex.renderToString(s, { displayMode: display, output: 'mathml', throwOnError: true, trust: false }); }
      catch (e) { throw new Error(e.message.replace('KaTeX parse error: ', 'Cannot read this equation: ')); }
      const math = mathml.replace(/^<span class="katex">/, '').replace(/<\/span>$/, '');
      return { html: `<!doctype html><body style="display:grid;place-items:center;min-height:90vh;font-size:26px;margin:0;padding:12px">${math}</body>`, text: math, name: 'equation.mathml' };
    },
  }),
  text('text-cleaner', 'brush-cleaning', 'Text cleaner', 'Tidy pasted writing: stray spaces, odd characters and blank lines.', '  Too   many    spaces here.  \n\n\n\n“Curly” quotes — and hidden​ characters.  ', (s, v) => {
    let t = s.replace(/\r\n?/g, '\n');
    if (v.invisible) t = t.replace(/[​-‍⁠﻿­]/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    if (v.quotes) t = t.replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...');
    if (v.spaces) t = t.replace(/[^\S\n]+/g, ' ');
    if (v.trim) t = t.split('\n').map(l => l.trim()).join('\n').trim();
    if (v.blank) t = t.replace(/\n{3,}/g, '\n\n');
    return { rows: [['Characters before', s.length], ['Characters after', t.length]], text: t };
  }, { fields: [check('trim', 'Trim each line', true), check('spaces', 'Collapse repeated spaces', true), check('blank', 'Collapse blank lines', true), check('invisible', 'Remove hidden characters', true), check('quotes', 'Straight quotes and dashes', false)] }),
  text('text-analyzer', 'chart-column', 'Text analyzer', 'Counts, reading time and the words used most often.', SAMPLE, s => {
    const w = words(s);
    const top = frequency(w.map(x => x.toLowerCase()).filter(x => !COMMON.has(x)), 15);
    return {
      rows: [['Words', w.length], ['Different words', new Set(w.map(x => x.toLowerCase())).size], ['Characters', characters(s)], ['Sentences', sentences(s).length], ['Paragraphs', paragraphs(s).length], ['Average word length', w.length ? (w.join('').length / w.length).toFixed(1) : 0], ['Average words per sentence', sentences(s).length ? (w.length / sentences(s).length).toFixed(1) : 0], ['Reading time', minutes(w.length, 230)]],
      table: top.length ? { head: ['Word', 'Times'], rows: top, name: 'word-frequency.csv' } : undefined,
    };
  }),
  text('word-counter', 'hash', 'Word counter', 'Count words, characters, sentences and paragraphs as you type.', SAMPLE, s => {
    const n = words(s).length;
    return { headline: [n.toLocaleString('en-US'), n === 1 ? 'word' : 'words'], rows: [['Characters', characters(s)], ['Characters without spaces', characters(s.replace(/\s/g, ''))], ['Sentences', sentences(s).length], ['Paragraphs', paragraphs(s).length], ['Lines', lines(s).length], ['Reading time', minutes(n, 230)], ['Speaking time', minutes(n, 140)]] };
  }, { label: 'Your writing', prose: true }),
  text('character-counter', 'case-sensitive', 'Character counter', 'Characters, letters and bytes, with a limit you choose.', SAMPLE, (s, v) => {
    const n = characters(s);
    return { headline: [n.toLocaleString('en-US'), 'characters'], rows: [...(v.limit > 0 ? [[n <= v.limit ? 'Left before the limit' : 'Over the limit by', Math.abs(v.limit - n)]] : []), ['Without spaces', characters(s.replace(/\s/g, ''))], ['Letters', (s.match(/\p{L}/gu) || []).length], ['Digits', (s.match(/\p{Nd}/gu) || []).length], ['Spaces', (s.match(/ /g) || []).length], ['Bytes in UTF-8', new TextEncoder().encode(s).length]] };
  }, { fields: [num('limit', 'Limit (optional)', 280)], prose: true }),
  text('reading-time', 'clock', 'Reading time calculator', 'How long a piece takes to read or say aloud.', SAMPLE, (s, v) => {
    const n = words(s).length;
    if (!(v.speed > 0)) throw new Error('Reading speed has to be more than zero.');
    return { headline: [minutes(n, v.speed), `to read at ${v.speed} words a minute`], rows: [['Words', n], ['Slow reader (150)', minutes(n, 150)], ['Fast reader (350)', minutes(n, 350)], ['Read aloud (140)', minutes(n, 140)]] };
  }, { fields: [num('speed', 'Words per minute', 230)], prose: true }),

  text('remove-duplicate-lines', 'copy-minus', 'Remove duplicate lines', 'Keep one of each line.', LIST, (s, v) => {
    const seen = new Set(), all = lines(s);
    const out = all.filter(l => { let k = v.trim ? l.trim() : l; if (v.nocase) k = k.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return { rows: [['Lines removed', all.length - out.length], ['Lines left', out.length]], text: out.join('\n') };
  }, { fields: [check('nocase', 'Ignore capitals'), check('trim', 'Ignore spaces at the ends', true)] }),
  text('sort-lines', 'arrow-down-a-z', 'Sort lines', 'Put lines in order: A to Z, by number or by length.', 'item 10\nitem 2\nItem 1\npear\napple', (s, v) => {
    const compare = new Intl.Collator(undefined, { numeric: v.how === 'natural', sensitivity: v.nocase ? 'accent' : 'variant' }).compare;
    const number = l => { const m = l.replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : Infinity; };
    const out = lines(s).sort(v.how === 'number' ? (a, b) => number(a) - number(b) || compare(a, b) : v.how === 'length' ? (a, b) => a.length - b.length || compare(a, b) : compare);
    return (v.reverse ? out.reverse() : out).join('\n');
  }, { fields: [sel('how', 'Order', [['natural', 'A to Z (2 before 10)'], ['plain', 'A to Z, plain'], ['number', 'By number'], ['length', 'By length']]), check('reverse', 'Reverse the order'), check('nocase', 'Ignore capitals', true)] }),
  text('reverse-lines', 'arrow-up-down', 'Reverse lines', 'Turn a list upside down, or mirror each line.', 'first\nsecond\nthird', (s, v) => v.what === 'lines' ? lines(s).reverse().join('\n') : v.what === 'words' ? lines(s).map(l => l.split(/(\s+)/).reverse().join('')).join('\n') : lines(s).map(l => [...new Intl.Segmenter().segment(l)].map(x => x.segment).reverse().join('')).join('\n'),
    { fields: [sel('what', 'Reverse', [['lines', 'Order of lines'], ['words', 'Words in each line'], ['letters', 'Letters in each line']])] }),
  text('remove-empty-lines', 'list-x', 'Remove empty lines', 'Delete the blank lines from a text.', 'one\n\n\ntwo\n   \nthree', (s, v) => {
    const all = lines(s), out = all.filter(l => v.spaces ? l.trim() !== '' : l !== '');
    return { rows: [['Lines removed', all.length - out.length]], text: out.join('\n') };
  }, { fields: [check('spaces', 'Also lines holding only spaces', true)] }),
  text('shuffle-lines', 'shuffle', 'Shuffle lines', 'Put lines in a random order.', 'Asha\nBen\nChloe\nDev\nElla', s => shuffle(lines(s)).join('\n'), { button: 'Shuffle again' }),
  text('line-numbers', 'list-ordered', 'Add line numbers', 'Number every line, from any starting point.', 'alpha\nbeta\ngamma', (s, v) => {
    const all = lines(s), width = String(v.start + all.length - 1).length;
    let n = Number.isInteger(v.start) ? v.start : 1;
    return all.map(l => v.skip && !l.trim() ? l : `${v.pad ? String(n++).padStart(width, '0') : n++}${v.mark}${l}`).join('\n');
  }, { fields: [num('start', 'Start at', 1), sel('mark', 'After the number', [['. ', 'Full stop'], [') ', 'Bracket'], [': ', 'Colon'], ['\t', 'Tab'], [' | ', 'Bar']]), check('pad', 'Pad with zeros'), check('skip', 'Skip blank lines')] }),
  text('trim-whitespace', 'scissors', 'Trim whitespace', 'Remove spaces and tabs at the edges of lines.', '   padded line   \n\tTabbed line\t\n', (s, v) => lines(s).map(l => v.side === 'both' ? l.trim() : v.side === 'start' ? l.trimStart() : l.trimEnd()).join('\n'),
    { fields: [sel('side', 'Trim', [['both', 'Both ends'], ['start', 'Start of lines'], ['end', 'End of lines']])] }),
  text('remove-extra-spaces', 'space', 'Remove extra spaces', 'Turn runs of spaces into a single space.', 'Too    many     spaces    between   words.', s => lines(s).map(l => l.replace(/[^\S\n]{2,}|\t| /g, ' ').trim()).join('\n')),
  text('whitespace-visualizer', 'pilcrow', 'Whitespace visualizer', 'Show spaces, tabs and hidden characters as visible marks.', 'two  spaces\ta tab and a​zero-width space ', s => {
    const marks = { ' ': '·', '\t': '→\t', '\r': '␍', '\n': '¶\n', ' ': '⍽', '​': '⟨ZWSP⟩', '‌': '⟨ZWNJ⟩', '‍': '⟨ZWJ⟩', '﻿': '⟨BOM⟩', '­': '⟨SHY⟩' };
    const count = re => (s.match(re) || []).length;
    return { rows: [['Spaces', count(/ /g)], ['Tabs', count(/\t/g)], ['Line breaks', count(/\n/g)], ['Unusual or hidden', count(/[ ­​-‍﻿ - 　]/g)]], text: s.replace(/[ \t\r\n ­​-‍﻿]/g, c => marks[c]).replace(/[ - 　]/g, '␣') };
  }),
  text('strip-html-tags', 'code-xml', 'Strip HTML tags', 'Keep the words of some HTML and drop the markup.', '<h1>Title</h1>\n<p>Some <b>bold</b> words &amp; a <a href="#">link</a>.</p><script>alert(1)</script>', async s => {
    const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
    return s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote)\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, '\t').replace(/<\/?[a-zA-Z!][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/g, '')
      .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(Math.min(0x10FFFF, parseInt(e.slice(e[1] === 'x' || e[1] === 'X' ? 2 : 1), e[1] === 'x' || e[1] === 'X' ? 16 : 10) || 0xFFFD)) : ent[e.toLowerCase()] ?? m)
      .replace(/[^\S\n\t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }, { label: 'HTML', accept: '.html,.htm,text/html' }),
  text('smart-quotes', 'quote', 'Smart quotes converter', 'Switch between straight and curly quotes.', `"It's a 'small' job," she said -- and done...`, (s, v) => v.to === 'curly'
    ? s.replace(/(^|[\s([{<—–-])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s([{<—–-])'(?=\d\d\b)/g, '$1’').replace(/(^|[\s([{<—–“-])'/g, '$1‘').replace(/'/g, '’').replace(/---/g, '—').replace(/--/g, '–').replace(/\.\.\./g, '…')
    : s.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"').replace(/—/g, '---').replace(/–/g, '--').replace(/…/g, '...'),
    { fields: [sel('to', 'Make quotes', [['curly', 'Curly'], ['straight', 'Straight']])], prose: true }),
  text('find-replace', 'replace', 'Find and replace', 'Swap words or patterns across a whole text.', 'colour, Colour and more colour.', (s, v) => {
    if (!v.find) return { note: 'Enter something to look for.', text: s };
    let re;
    try { re = new RegExp(v.regex ? v.find : v.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), `gu${v.nocase ? 'i' : ''}m`); }
    catch (e) { throw new Error(`That pattern has a mistake: ${e.message}`); }
    const bounded = v.whole ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${re.source})(?![\\p{L}\\p{N}_])`, re.flags) : re;
    const count = [...s.matchAll(bounded)].length;
    return { rows: [['Replaced', count]], text: v.regex ? s.replace(bounded, v.with.replace(/\\n/g, '\n').replace(/\\t/g, '\t')) : s.replace(bounded, () => v.with) };
  }, { fields: [line('find', 'Find', 'colour'), line('with', 'Replace with', 'color'), check('nocase', 'Ignore capitals', true), check('whole', 'Whole words only'), check('regex', 'Treat as a regular expression')] }),

  finder('extract-urls', 'link', 'Extract links', 'Pull every web address out of a text.', 'link', find.urls),
  finder('extract-emails', 'at-sign', 'Extract email addresses', 'Pull the email addresses out of a text.', 'address', find.emails),
  finder('extract-hashtags', 'hash', 'Extract hashtags', 'List the hashtags used in a post.', 'hashtag', find.hashtags, 'New post #Travel #food2026 #café and #travel again.'),
  finder('extract-mentions', 'user-round', 'Extract mentions', 'List the @names mentioned in a text.', 'mention', find.mentions, 'Thanks @asha and @ben_k! Mail me at someone@example.com, cc @chloe.'),
  finder('extract-numbers', 'binary', 'Extract numbers', 'Collect the numbers from a text.', 'number', find.numbers),
  finder('extract-phone-numbers', 'phone', 'Extract phone numbers', 'Find things that look like phone numbers.', 'phone number', find.phones, 'Call +44 20 7946 0958 or (022) 2765-4321. Ordered on 2026-12-05.'),
  text('duplicate-word-finder', 'copy', 'Duplicate word finder', 'Find words typed twice in a row and words used often.', 'This is is a test of of the the finder. The finder works.', (s, v) => {
    const doubled = [];
    lines(s).forEach((l, i) => { for (const m of l.matchAll(/(?<![\p{L}\p{N}])([\p{L}\p{N}'’]+)\s+(?=\1(?![\p{L}\p{N}'’]))/giu)) doubled.push([i + 1, `${m[1]} ${m[1]}`]); });
    const often = frequency(words(s).map(w => w.toLowerCase()).filter(w => !v.common || !COMMON.has(w)), 500).filter(r => r[1] > 1).slice(0, 40);
    return { rows: [['Doubled words in a row', doubled.length ? doubled.map(d => `line ${d[0]}: ${d[1]}`).join('\n') : 'none']], table: often.length ? { head: ['Word', 'Times used'], rows: often } : undefined, note: often.length ? undefined : 'No word is used more than once.' };
  }, { fields: [check('common', 'Leave out everyday words', true)], prose: true }),
  text('repeated-phrase-finder', 'repeat-2', 'Repeated phrase finder', 'Spot runs of words that keep coming back.', 'At the end of the day we ship. At the end of the day we rest. The end of the day is near.', (s, v) => {
    const found = new Map();
    for (const part of sentences(s)) {
      const w = words(part).map(x => x.toLowerCase());
      for (let i = 0; i + v.size <= w.length; i++) { const k = w.slice(i, i + v.size).join(' '); found.set(k, (found.get(k) || 0) + 1); }
    }
    const rows = [...found].filter(r => r[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 100);
    return rows.length ? { table: { head: ['Phrase', 'Times'], rows } } : { note: `No ${v.size}-word phrase appears twice.` };
  }, { fields: [sel('size', 'Words in a phrase', [['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], '3')], prose: true }),

  text('case-converter', 'case-upper', 'Case converter', 'Upper, lower, title, sentence and code styles, each ready to copy.', 'the quick brown fox jumps over the lazy dog',
    s => ({ copies: [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case'], ['camel', 'camelCase'], ['pascal', 'PascalCase'], ['snake', 'snake_case'], ['kebab', 'kebab-case'], ['constant', 'CONSTANT_CASE'], ['dot', 'dot.case'], ['path', 'path/case']].map(([key, name]) => [name, cases[key](s)]), name: 'cases.txt' }),
    { stack: true, rows: 4, help: 'Tap a result to copy it.' }),
  caseTool('camel-case', 'case-sensitive', 'camelCase converter', 'Join words the camelCase way, line by line.', 'camel'),
  caseTool('pascal-case', 'case-sensitive', 'PascalCase converter', 'Join words the PascalCase way, line by line.', 'pascal'),
  caseTool('snake-case', 'minus', 'snake_case converter', 'Join words with underscores, line by line.', 'snake'),
  caseTool('kebab-case', 'minus', 'kebab-case converter', 'Join words with hyphens, line by line.', 'kebab'),
  caseTool('constant-case', 'case-upper', 'CONSTANT_CASE converter', 'Capital letters with underscores, for constants.', 'constant'),
  caseTool('dot-case', 'dot', 'dot.case converter', 'Join words with full stops, line by line.', 'dot'),
  caseTool('path-case', 'slash', 'path/case converter', 'Join words with slashes, line by line.', 'path'),
  caseTool('lowercase', 'case-lower', 'Lowercase converter', 'Make every letter small.', 'lower'),
  caseTool('uppercase', 'case-upper', 'Uppercase converter', 'Make every letter a capital.', 'upper'),
  caseTool('title-case', 'heading', 'Title case converter', 'Capitalise a heading, leaving little words small.', 'title'),
  caseTool('sentence-case', 'text-cursor', 'Sentence case converter', 'Capital letter at the start of each sentence only.', 'sentence'),
  text('slug-generator', 'link-2', 'Slug generator', 'Turn a title into a clean piece of a web address.', 'Crème Brûlée: 10 Tips & Tricks!\nWhat’s new in 2026?', (s, v) => lines(s).map(l => { const t = slug(l, v.mark); return v.max > 0 && t.length > v.max ? t.slice(0, v.max + 1).replace(new RegExp(`\\${v.mark}[^\\${v.mark}]*$`), '') : t; }).join('\n'),
    { fields: [sel('mark', 'Separator', [['-', 'Hyphen'], ['_', 'Underscore']]), num('max', 'Longest length (optional)', '')], label: 'Titles, one per line' }),

  tool('sentence-counter', 'text', 'list-checks', 'Sentence counter', 'Count sentences and see how long each one is.', {
    accept: '.txt,.md,text/plain', fields: [area('text', 'Your writing', SAMPLE, { prose: true })],
    run: ({ text: s }) => { const all = sentences(s); return { headline: [all.length, all.length === 1 ? 'sentence' : 'sentences'], table: all.length ? { head: ['#', 'Words', 'Sentence'], rows: all.map((x, i) => [i + 1, words(x).length, x.trim()]) } : undefined }; },
  }),
  text('paragraph-counter', 'text', 'Paragraph counter', 'Count paragraphs and the words in each.', 'First paragraph here.\nStill the first.\n\nSecond one.\n\nThird and last.', s => { const all = paragraphs(s); return { headline: [all.length, all.length === 1 ? 'paragraph' : 'paragraphs'], table: all.length ? { head: ['#', 'Words', 'Starts with'], rows: all.map((x, i) => [i + 1, words(x).length, x.trim().slice(0, 60)]) } : undefined }; }, { prose: true }),
  text('line-counter', 'rows-3', 'Line counter', 'Count all, filled, empty and unique lines.', LIST, s => { const all = lines(s); return { headline: [all.length, all.length === 1 ? 'line' : 'lines'], rows: [['With text', all.filter(l => l.trim()).length], ['Empty', all.filter(l => !l.trim()).length], ['Different lines', new Set(all).size], ['Longest line', `${Math.max(0, ...all.map(l => l.length))} characters`]] }; }),

  tool('text-diff', 'text', 'file-diff', 'Text compare', 'See which lines changed between two texts.', {
    fields: [area('a', 'Original', 'apples\nbread\nmilk', { rows: 8 }), area('b', 'Changed', 'apples\nbrown bread\nmilk\neggs', { rows: 8 }), check('ignoreCase', 'Ignore capitals'), check('ignoreSpace', 'Ignore spacing')],
    run: v => lineDiff(v.a, v.b, v),
  }),
  tool('markdown-diff', 'text', 'git-compare', 'Markdown compare', 'Compare two Markdown drafts line by line.', {
    fields: [area('a', 'Earlier draft', '# Plan\n\n- walk\n- read', { rows: 8 }), area('b', 'Later draft', '# Plan\n\n- walk\n- **read** a book\n- sleep', { rows: 8 }), check('ignoreSpace', 'Ignore spacing', true)],
    run: v => lineDiff(v.a, v.b, v),
  }),
  tool('lorem-ipsum', 'text', 'text-quote', 'Lorem ipsum generator', 'Placeholder text by paragraphs, sentences or words.', {
    fields: [num('count', 'How many', 3), sel('unit', 'Of', [['p', 'Paragraphs'], ['s', 'Sentences'], ['w', 'Words']]), check('classic', 'Start with “Lorem ipsum”', true), check('html', 'Wrap paragraphs in <p>')],
    button: 'Write more', prose: true,
    run: ({ count, unit, classic, html }) => {
      if (!(count >= 1 && count <= 500)) throw new Error('Choose a number from 1 to 500.');
      const opening = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';
      if (unit === 'w') { const w = Array.from({ length: Math.floor(count) }, () => pick(LOREM)); if (classic) w.splice(0, Math.min(5, w.length), ...LOREM.slice(0, Math.min(5, w.length))); return cap(w.join(' ')) + '.'; }
      const make = n => Array.from({ length: n }, loremSentence);
      if (unit === 's') { const s = make(Math.floor(count)); if (classic) s[0] = opening; return s.join(' '); }
      const p = Array.from({ length: Math.floor(count) }, () => make(3 + randomBelow(4)));
      if (classic) p[0][0] = opening;
      return p.map(s => html ? `<p>${s.join(' ')}</p>` : s.join(' ')).join(html ? '\n' : '\n\n');
    },
  }),

  text('markdown-to-html', 'file-code', 'Markdown to HTML', 'Turn Markdown into HTML you can paste into a page.', MD, async (s, v) => { const body = await marked(s); return { text: v.full ? page(body) : body, name: 'page.html', mime: 'text/html' }; }, { label: 'Markdown', fields: [check('full', 'Make a complete page')] }),
  text('html-to-markdown', 'file-down', 'HTML to Markdown', 'Turn a piece of HTML back into Markdown.', '<h2>Shopping</h2>\n<ul><li><strong>Milk</strong></li><li><a href="https://example.com">Recipe</a></li></ul>', async s => {
    const Turndown = await lib('turndown');
    const td = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
    td.remove(['script', 'style', 'noscript']);
    return { text: td.turndown(s), name: 'page.md', mime: 'text/markdown' };
  }, { label: 'HTML', accept: '.html,.htm,text/html' }),
  text('markdown-toc', 'table-of-contents', 'Markdown table of contents', 'Build a linked contents list from your headings.', '# Guide\n## Install\n### On Mac\n## Use\n```\n# not a heading\n```\n## Use', (s, v) => toc(s, { max: Number(v.max), numbered: v.numbered }) || { note: 'No headings found. Headings start with #.' },
    { label: 'Markdown', fields: [sel('max', 'Deepest level', ['1', '2', '3', '4', '5', '6'], '6'), check('numbered', 'Numbered')] }),
  text('markdown-link-extractor', 'external-link', 'Markdown link extractor', 'List the links and images in a Markdown file.', '[Docs](https://example.com/docs) ![Logo](logo.png) [ref link][a]\n\n[a]: https://example.org', s => { const rows = links(s); return rows.length ? { table: { head: ['Kind', 'Text', 'Address'], rows, name: 'links.csv' } } : { note: 'No links found.' }; }, { label: 'Markdown' }),
  text('markdown-formatter', 'wand-sparkles', 'Markdown formatter', 'Even out headings, list marks and blank lines.', '#Title\n* one\n* two   \n\n\n\n##  Next ##\ntext', formatMarkdown, { label: 'Markdown' }),

  text('fancy-text-generator', 'sparkles', 'Fancy text generator', 'Your words in many Unicode letter styles, ready to copy.', 'Simply Sorted',
    (s, v) => v.way === 'plain' ? plain(s) : { copies: [...Object.keys(styles).map(n => [n, style(s, styles[n])]), ['Struck through', strike(s)], ['Underlined', strike(s, '̲')], ['Upside down', upsideDown(s)]], name: 'fancy-text.txt' },
    { label: 'Your text', prose: true, accept: null, stack: true, rows: 3, fields: [sel('way', 'Direction', [['style', 'Style my text'], ['plain', 'Back to plain text']])], help: 'Tap a style to copy it. Screen readers often cannot read these letters, so use them sparingly.' }),
  styled('bold-text-generator', 'bold', 'Bold text generator', 'Bold-looking letters you can paste where formatting is not allowed.', ['Bold', 'Bold serif', 'Bold italic']),
  styled('italic-text-generator', 'italic', 'Italic text generator', 'Slanted letters you can paste anywhere.', ['Italic', 'Italic serif', 'Bold italic']),
  styled('cursive-text-generator', 'signature', 'Cursive text generator', 'Handwriting-style Unicode letters.', ['Cursive', 'Bold cursive']),
  text('strikethrough-text', 'strikethrough', 'Strikethrough text', 'Put a line through your words, as plain characters.', 'No longer needed', (s, v) => strike(s, v.mark), { fields: [sel('mark', 'Style', [['̶', 'Through'], ['̵', 'Short through'], ['̲', 'Underline'], ['̳', 'Double underline'], ['̸', 'Slashed']])], prose: true, accept: null }),
  text('upside-down-text', 'flip-vertical-2', 'Upside down text', 'Flip your words over.', 'Hello, world!', upsideDown, { prose: true }),
  styled('small-caps-text', 'case-upper', 'Small caps text', 'Small capital letters made of Unicode characters.', ['Small capitals']),
  styled('bubble-text', 'circle', 'Bubble text', 'Letters inside circles and squares.', ['Bubbles', 'Dark bubbles', 'Squares']),
  text('fancy-to-plain-text', 'remove-formatting', 'Fancy to plain text', 'Turn styled Unicode letters back into ordinary ones.', '𝗦𝗶𝗺𝗽𝗹𝘆 𝒮ℴ𝓇𝓉ℯ𝒹 ⓈⓄ̶ｆａｒ', plain, { prose: true }),
];
