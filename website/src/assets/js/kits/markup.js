// Small formatters for XML, HTML, CSS and SQL. They keep every bit of content and only move space.

/* XML: a strict reading that reports the first mistake with its line number */
export function readXml(src, { space: keepSpace = false } = {}) {
  let i = 0;
  const root = { children: [] }, stack = [root];
  const line = at => src.slice(0, at).split('\n').length;
  const fail = (what, at = i) => { const e = new Error(`Line ${line(at)}: ${what}.`); e.line = line(at); throw e; };
  const until = (end, what) => { const at = src.indexOf(end, i); if (at < 0) fail(`${what} is never closed`); const out = src.slice(i, at + end.length); i = at + end.length; return out; };
  const checkText = (t, at) => { const m = t.match(/&(?!(#\d+|#x[0-9a-fA-F]+|[A-Za-z_][\w.-]*);)/); if (m) fail('a lone & has to be written as &amp;', at + m.index); };
  let roots = 0;
  const NAME = /^[\p{L}_:][\p{L}\p{N}_.:\-]*/u;
  src = src.replace(/^﻿/, '');
  const doctype = /<!DOCTYPE[^>]*\[/.test(src);
  while (i < src.length) {
    const top = stack.at(-1);
    if (src[i] !== '<') {
      const at = i; let end = src.indexOf('<', i); if (end < 0) end = src.length;
      const t = src.slice(i, end); i = end;
      if (stack.length === 1 && t.trim()) fail('there is text outside the root element', at + t.search(/\S/));
      if (!doctype) checkText(t, at);
      if (t.trim() || keepSpace) top.children.push({ text: t });
      continue;
    }
    if (src.startsWith('<!--', i)) { top.children.push({ raw: until('-->', 'a comment') }); continue; }
    if (src.startsWith('<![CDATA[', i)) { top.children.push({ text: until(']]>', 'a CDATA section') }); continue; }
    if (src.startsWith('<?', i)) { top.children.push({ raw: until('?>', 'an instruction') }); continue; }
    if (src.startsWith('<!', i)) { const open = src.indexOf('[', i), close = src.indexOf('>', i); top.children.push({ raw: open >= 0 && open < close ? until(']>', 'the document type') : until('>', 'a declaration') }); continue; }
    if (src[i + 1] === '/') {
      const at = i, m = until('>', 'a closing tag').match(/^<\/([^\s>]+)\s*>$/);
      if (!m) fail('this closing tag is malformed', at);
      if (stack.length === 1) fail(`</${m[1]}> closes a tag that was never opened`, at);
      if (stack.at(-1).name !== m[1]) fail(`</${m[1]}> found where </${stack.at(-1).name}> was expected`, at);
      stack.pop(); continue;
    }
    const at = i; i++;
    const name = src.slice(i).match(NAME)?.[0];
    if (!name) fail('a < that does not start a tag has to be written as &lt;', at);
    i += name.length;
    const attrs = [], seen = new Set();
    for (;;) {
      const space = src.slice(i).match(/^\s*/)[0]; i += space.length;
      if (src.startsWith('/>', i)) { i += 2; break; }
      if (src[i] === '>') { i++; stack.push(null); break; }
      if (i >= src.length) fail(`the tag <${name}> is never closed`, at);
      const a = src.slice(i).match(/^([\p{L}_:][\p{L}\p{N}_.:\-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/u);
      if (!a || !space) fail(`<${name}> has an attribute that is not written as name="value"`, i);
      if (seen.has(a[1])) fail(`<${name}> has the attribute ${a[1]} twice`, i);
      seen.add(a[1]); checkText(a[2], i); attrs.push(`${a[1]}=${a[2]}`); i += a[0].length;
    }
    const node = { name, attrs, children: [] };
    if (stack.length === 1 || (stack.length === 2 && stack[1] === null)) roots++;
    if (stack.at(-1) === null) { stack.pop(); stack.at(-1).children.push(node); stack.push(node); }
    else top.children.push(node);
    if (roots > 1) fail('a document can only have one root element', at);
  }
  if (stack.length > 1) fail(`<${stack.at(-1).name}> is never closed`, src.length);
  if (!roots) fail('there is no element here');
  return root.children;
}

export function writeXml(nodes, indent = '  ') {
  const open = n => `<${[n.name, ...n.attrs].join(' ')}`;
  const walk = (n, d) => {
    const pad = indent.repeat(d);
    if (n.raw) return pad + n.raw;
    if (n.text !== undefined) return pad + n.text.trim();
    if (!n.children.length) return `${pad}${open(n)}/>`;
    // Text and tags mixed together: leave the inside exactly as written.
    if (n.children.some(c => c.text !== undefined)) return pad + inline(n);
    return `${pad}${open(n)}>\n${n.children.map(c => walk(c, d + 1)).join('\n')}\n${pad}</${n.name}>`;
  };
  const inline = n => n.raw ?? n.text ?? (n.children.length ? `${open(n)}>${n.children.map(inline).join('')}</${n.name}>` : `${open(n)}/>`);
  return nodes.map(n => walk(n, 0)).join('\n');
}

/* HTML */
const VOID = new Set('area base br col embed hr img input link meta source track wbr !doctype'.split(' '));
const RAW = new Set(['script', 'style', 'pre', 'textarea']);
const INLINE = new Set('a abbr b bdi bdo br cite code data dfn em i kbd mark q s samp small span strong sub sup time u var wbr img button input label select textarea'.split(' '));

export function htmlTokens(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('<!--', i)) { const end = src.indexOf('-->', i + 4); const stop = end < 0 ? src.length : end + 3; out.push({ type: 'comment', raw: src.slice(i, stop) }); i = stop; continue; }
    const tag = src.slice(i).match(/^<(\/?)([a-zA-Z!][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/);
    if (tag) {
      const name = tag[2].toLowerCase(), closing = !!tag[1];
      out.push({ type: closing ? 'close' : 'open', name, raw: tag[0], selfClosed: tag[3].trimEnd().endsWith('/') || VOID.has(name) });
      i += tag[0].length;
      if (!closing && RAW.has(name)) {
        const end = src.slice(i).search(new RegExp(`</${name}\\s*>`, 'i'));
        const body = end < 0 ? src.slice(i) : src.slice(i, i + end);
        if (body) out.push({ type: 'raw', name, raw: body });
        i += body.length;
      }
      continue;
    }
    let next = src.indexOf('<', i + 1); if (next < 0) next = src.length;
    const last = out.at(-1);
    if (last?.type === 'text') last.raw += src.slice(i, next); else out.push({ type: 'text', raw: src.slice(i, next) });
    i = next;
  }
  return out;
}

const tidyTag = raw => raw.replace(/("[^"]*"|'[^']*')|\s+/g, (m, q) => q ?? ' ').replace(/ (\/?)>$/, '$1>');

export function formatHtml(src, indent = '  ') {
  const tokens = htmlTokens(src), out = [], stack = [];
  const pad = () => indent.repeat(stack.length);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'text') { const s = t.raw.replace(/\s+/g, ' ').trim(); if (s) out.push(pad() + s); continue; }
    if (t.type === 'comment') { out.push(pad() + t.raw); continue; }
    if (t.type === 'raw') { out[out.length - 1] += t.raw; const next = tokens[i + 1]; if (next?.type === 'close') { out[out.length - 1] += next.raw; stack.pop(); i++; } continue; }
    if (t.type === 'close') { const at = stack.lastIndexOf(t.name); if (at >= 0) stack.length = at; out.push(pad() + t.raw); continue; }
    // Keep a short element with only text on one line.
    const a = tokens[i + 1], b = tokens[i + 2];
    if (!t.selfClosed && !RAW.has(t.name)) {
      if (a?.type === 'close' && a.name === t.name) { out.push(pad() + tidyTag(t.raw) + a.raw); i++; continue; }
      if (a?.type === 'text' && b?.type === 'close' && b.name === t.name && a.raw.trim().length < 80) { out.push(pad() + tidyTag(t.raw) + a.raw.replace(/\s+/g, ' ') + b.raw); i += 2; continue; }
    }
    out.push(pad() + tidyTag(t.raw));
    if (RAW.has(t.name) && a?.type === 'close') { out[out.length - 1] += a.raw; i++; }
    else if (!t.selfClosed) stack.push(t.name);
  }
  return out.join('\n');
}

export function minifyHtml(src, { comments = true } = {}) {
  const tokens = htmlTokens(src).filter(t => !(comments && t.type === 'comment' && !/^<!--\[if|^<!--!/.test(t.raw)));
  // Join texts that were separated only by a removed comment.
  const joined = [];
  for (const t of tokens) { if (t.type === 'text' && joined.at(-1)?.type === 'text') joined.at(-1).raw += t.raw; else joined.push({ ...t }); }
  const block = t => !t || ((t.type === 'open' || t.type === 'close') && !INLINE.has(t.name));
  return joined.map((t, i) => {
    if (t.type === 'open') return tidyTag(t.raw);
    if (t.type !== 'text') return t.raw;
    let s = t.raw.replace(/[ \t\r\n\f]+/g, ' ');
    if (block(joined[i - 1])) s = s.replace(/^ /, '');
    if (block(joined[i + 1])) s = s.replace(/ $/, '');
    return s;
  }).join('').trim();
}

/* CSS */
function guard(src, keepComments) {
  const kept = [];
  const safe = src.replace(/\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|url\(\s*[^"')\s][^)]*\)/g, m => {
    if (m.startsWith('/*') && !keepComments && !m.startsWith('/*!')) return ' ';
    kept.push(m); return `\u0001${kept.length - 1}\u0002`;
  });
  return { safe, restore: s => s.replace(/\u0001(\d+)\u0002/g, (_, n) => kept[n]) };
}
// Splits into preludes and declarations at braces and semicolons that are not inside brackets.
function pieces(safe) {
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < safe.length; i++) {
    const c = safe[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    else if (!depth && (c === '{' || c === ';' || c === '}')) { out.push([safe.slice(from, i), c]); from = i + 1; }
  }
  if (safe.slice(from).trim()) out.push([safe.slice(from), '']);
  return out;
}
const squeeze = s => s.replace(/\s+/g, ' ').trim();
const declaration = (s, gap) => { const at = s.indexOf(':'); if (at < 0 || s.startsWith('@')) return squeeze(s); const value = squeeze(s.slice(at + 1)); return `${squeeze(s.slice(0, at))}:${gap}${gap ? value : value.replace(/\s*,\s*/g, ',').replace(/\s*!important/i, '!important')}`; };

export function formatCss(src, indent = '  ') {
  const { safe, restore } = guard(src, true);
  let out = '', depth = 0;
  const pad = () => indent.repeat(depth);
  for (let [text, end] of pieces(safe)) {
    // Comments that stand on their own go on their own line.
    text = text.replace(/^(\s*\u0001\d+\u0002)+(?=\s|$)/, m => { const only = restore(m).trim(); if (!only.startsWith('/*')) return m; out += `${pad()}${only}\n`; return ''; });
    const body = squeeze(text);
    if (end === '{') { out += `${pad()}${body.replace(/\s*,\s*/g, depth && !body.startsWith('@') ? `,\n${pad()}` : body.startsWith('@') ? ', ' : ',\n')} {\n`; depth++; }
    else if (end === '}') { if (body) out += `${pad()}${declaration(body, ' ')};\n`; depth = Math.max(0, depth - 1); out += `${pad()}}\n${depth ? '' : '\n'}`; }
    else if (body) out += `${pad()}${declaration(body, ' ')}${end}\n`;
  }
  return restore(out).trim();
}

export function minifyCss(src) {
  const { safe, restore } = guard(src, false);
  let out = '';
  for (const [text, end] of pieces(safe)) {
    const body = squeeze(text);
    if (end === '{') out += `${body.replace(/\s*([,>~])\s*/g, '$1')}{`;
    else if (end === '}') { out += body ? declaration(body, '') : ''; out = out.replace(/;$/, '') + '}'; out = out.replace(/[^{};]+\{\}$/, ''); }
    else if (body) out += declaration(body, '') + end;
  }
  return restore(out).trim();
}

/* SQL */
export function minifySql(src) {
  const kept = [];
  const safe = src.replace(/'(?:[^'\\]|\\.|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|#[^\n]*(?=\n|$)|\/\*[\s\S]*?(?:\*\/|$)/g, m => {
    if (m.startsWith('--') || m.startsWith('/*') || m.startsWith('#')) return ' ';
    kept.push(m); return `\u0001${kept.length - 1}\u0002`;
  });
  return safe.replace(/\s+/g, ' ').replace(/ ?([,()]) ?/g, '$1').replace(/\)(?=[A-Za-z\u0001])/g, ') ').replace(/\b(IN|VALUES|AS|AND|OR|ON|EXISTS|FROM|WHERE|SELECT)\(/gi, '$1 (').trim().replace(/\u0001(\d+)\u0002/g, (_, n) => kept[n]);
}
