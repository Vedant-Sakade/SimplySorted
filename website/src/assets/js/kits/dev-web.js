// Developer tools: web addresses, requests, the browser and quick references.
import { tool, textTool, area, line, num, sel, check, lines, plural } from './f.js';
import { el } from '../ui.js';

const dev = (id, icon, name, desc, more) => tool(id, 'developer', icon, name, desc, more);
const code = (id, icon, name, desc, sample, run, more) => textTool(id, 'developer', icon, name, desc, sample, run, more);

const reference = (id, icon, name, desc, head, rows, placeholder, more = {}) => dev(id, icon, name, desc, {
  fields: [line('q', 'Search', '', { placeholder, wide: true })], stack: true,
  run: ({ q }) => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = rows.filter(r => words.every(w => r.join(' ').toLowerCase().includes(w)));
    return hit.length ? { table: { head, rows: hit, name: `${id}.csv` } } : { note: 'Nothing matches that search.' };
  }, ...more,
});

/* cron */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
const FIELDS = [['minute', 0, 59], ['hour', 0, 23], ['day of month', 1, 31], ['month', 1, 12, MONTHS], ['day of week', 0, 7, DAYS]];
export function cron(expression) {
  const src = MACROS[expression.trim().toLowerCase()] || expression.trim();
  const parts = src.split(/\s+/);
  if (parts.length !== 5) throw new Error('A cron line here has five parts: minute, hour, day, month and weekday.');
  const sets = parts.map((part, i) => {
    const [label, min, max, names] = FIELDS[i];
    const value = v => { const n = names?.findIndex(x => x.slice(0, 3).toLowerCase() === v.toLowerCase()); const out = n >= 0 ? n + (i === 3 ? 1 : 0) : /^\d+$/.test(v) ? Number(v) : NaN; if (!(out >= min && out <= max)) throw new Error(`“${v}” is not a valid ${label} (${min} to ${max}).`); return out; };
    const set = new Set();
    for (const item of part.split(',')) {
      const m = item.match(/^(\*|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/);
      if (!m || m[2] === '0') throw new Error(`Cannot read “${item}” in the ${label} part.`);
      let from = min, to = i === 4 ? 6 : max;
      if (m[1] !== '*') { const [a, b] = m[1].split('-'); from = value(a); to = b !== undefined ? value(b) : m[2] ? (i === 4 ? 6 : max) : from; }
      if (to < from) throw new Error(`The range “${m[1]}” runs backwards.`);
      for (let v = from; v <= to; v += Number(m[2] || 1)) set.add(i === 4 && v === 7 ? 0 : v);
    }
    return [...set].sort((a, b) => a - b);
  });
  return { parts, sets, eitherDay: !parts[2].startsWith('*') && !parts[4].startsWith('*') };
}
export function nextRuns(expression, from = new Date(), count = 8) {
  const { sets: [mins, hours, doms, months, dows], eitherDay } = cron(expression);
  const out = [], day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 0; i < 366 * 9 && out.length < count; i++, day.setDate(day.getDate() + 1)) {
    if (!months.includes(day.getMonth() + 1)) continue;
    const a = doms.includes(day.getDate()), b = dows.includes(day.getDay());
    if (eitherDay ? !(a || b) : !(a && b)) continue;
    for (const h of hours) for (const m of mins) {
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
      if (t > from && t.getHours() === h && out.length < count) out.push(t);
    }
  }
  return out;
}
const joinWords = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
export function sayCron(expression) {
  const { parts, sets: [mins, hours, doms, months, dows], eitherDay } = cron(expression);
  const two = n => String(n).padStart(2, '0');
  let time;
  const step = p => p.match(/^\*\/(\d+)$/)?.[1];
  if (parts[0] === '*' && parts[1] === '*') time = 'Every minute';
  else if (step(parts[0]) && parts[1] === '*') time = `Every ${step(parts[0])} minutes`;
  else if (mins.length === 1 && parts[1] === '*') time = mins[0] ? `At ${mins[0]} minutes past every hour` : 'At the start of every hour';
  else if (mins.length === 1 && step(parts[1])) time = `Every ${step(parts[1])} hours, at minute ${mins[0]}`;
  else if (mins.length * hours.length <= 6) time = `At ${joinWords(hours.flatMap(h => mins.map(m => `${two(h)}:${two(m)}`)))}`;
  else time = `At minute ${parts[0] === '*' ? 'every' : joinWords(mins.map(String))} during ${parts[1] === '*' ? 'every hour' : `hour ${joinWords(hours.map(String))}`}`;
  const dayPart = !parts[2].startsWith('*') || parts[2] !== '*' ? `day ${joinWords(doms.map(String))} of the month` : '';
  const weekPart = parts[4] !== '*' ? (dows.join() === '1,2,3,4,5' ? 'Monday to Friday' : joinWords(dows.map(d => DAYS[d]))) : '';
  const days = parts[2] === '*' && parts[4] === '*' ? (/^At \d/.test(time) ? ', every day' : '') : parts[2] === '*' ? `, on ${weekPart}` : parts[4] === '*' ? `, on ${dayPart}` : `, on ${dayPart} ${eitherDay ? 'and also on' : 'when it is'} ${weekPart}`;
  const month = parts[3] === '*' ? '' : `, in ${joinWords(months.map(m => MONTHS[m - 1]))}`;
  return `${time}${days}${month}.`;
}

/* addresses */
export function readUrl(text) {
  const s = text.trim();
  if (!s) throw new Error('Paste a web address.');
  try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d/.test(s) ? s : `https://${s}`); }
  catch { throw new Error('That is not a web address I can read.'); }
}
const TRACKERS = /^(utm_\w+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|igsh|igshid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|vero_id|oly_anon_id|oly_enc_id|s_cid|ref_src|ref_url|spm|scm|_openstat)$/i;
export function clean(text, { utmOnly = false } = {}) {
  const u = readUrl(text);
  const removed = [];
  const kept = u.search.slice(1).split('&').filter(Boolean).filter(pair => {
    let key = pair.split('=')[0]; try { key = decodeURIComponent(key); } catch {}
    const siSite = /(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/.test(u.hostname) && key === 'si';
    const drop = utmOnly ? /^utm_/i.test(key) : TRACKERS.test(key) || siSite;
    if (drop) removed.push(key);
    return !drop;
  });
  u.search = kept.length ? `?${kept.join('&')}` : '';
  return { url: u.href, removed };
}
const decodePart = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
export const readQuery = text => {
  let s = text.trim();
  if (s.includes('?')) s = s.slice(s.indexOf('?') + 1);
  s = s.split('#')[0];
  return s.split('&').filter(Boolean).map(p => { const i = p.indexOf('='); return i < 0 ? [decodePart(p), ''] : [decodePart(p.slice(0, i)), decodePart(p.slice(i + 1))]; });
};
export const pairsFrom = (text, mark = /[=:]/) => lines(text).filter(l => l.trim()).map(l => { const m = l.match(mark); return m ? [l.slice(0, m.index).trim(), l.slice(m.index + 1).trim()] : [l.trim(), '']; });

/* requests */
export function splitCommand(src) {
  const out = []; let word = null, i = 0;
  const s = src.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
  const escapes = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' };
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { if (word !== null) out.push(word); word = null; i++; continue; }
    word ??= '';
    if (c === "'" || (c === '$' && s[i + 1] === "'")) {
      const ansi = c === '$'; i += ansi ? 2 : 1;
      while (i < s.length && s[i] !== "'") { if (ansi && s[i] === '\\') { word += escapes[s[i + 1]] ?? `\\${s[i + 1]}`; i += 2; } else word += s[i++]; }
      if (i >= s.length) throw new Error('A single quote is never closed.');
      i++;
    } else if (c === '"') {
      i++;
      while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && '"\\$`'.includes(s[i + 1])) i++; word += s[i++]; }
      if (i >= s.length) throw new Error('A double quote is never closed.');
      i++;
    } else if (c === '\\') { word += s[i + 1] ?? ''; i += 2; }
    else { word += c; i++; }
  }
  if (word !== null) out.push(word);
  return out;
}
const TAKES = { '-X': 'method', '--request': 'method', '-H': 'header', '--header': 'header', '-d': 'data', '--data': 'data', '--data-raw': 'raw', '--data-binary': 'data', '--data-ascii': 'data', '--data-urlencode': 'urlencode', '--json': 'json', '-u': 'user', '--user': 'user', '-A': 'agent', '--user-agent': 'agent', '-e': 'referer', '--referer': 'referer', '-b': 'cookie', '--cookie': 'cookie', '--url': 'url', '-F': 'form', '--form': 'form', '-o': 'skip', '--output': 'skip', '-m': 'skip', '--max-time': 'skip', '--connect-timeout': 'skip', '--retry': 'skip', '-w': 'skip', '--write-out': 'skip', '-x': 'skip', '--proxy': 'skip' };
export function readCurl(command) {
  const args = splitCommand(command.trim().replace(/^\$\s+/, ''));
  if (args.shift() !== 'curl') throw new Error('The command should start with curl.');
  const r = { method: '', url: '', headers: [], data: [], form: [], notes: [] };
  let get = false;
  for (let i = 0; i < args.length; i++) {
    let a = args[i], value;
    if (/^--[^=]+=/.test(a)) { [a, value] = [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]; }
    else if (/^-[A-Za-z]./.test(a) && TAKES[a.slice(0, 2)]) { [a, value] = [a.slice(0, 2), a.slice(2)]; }
    const kind = TAKES[a];
    if (kind) {
      value ??= args[++i];
      if (value === undefined) throw new Error(`${a} needs a value after it.`);
      if (kind === 'method') r.method = value.toUpperCase();
      else if (kind === 'header') { const c = value.indexOf(':'); if (c > 0) r.headers.push([value.slice(0, c).trim(), value.slice(c + 1).trim()]); }
      else if (kind === 'data' || kind === 'raw') { if (kind === 'data' && value.startsWith('@')) r.notes.push(`The body comes from the file ${value.slice(1)}.`); r.data.push(value); }
      else if (kind === 'urlencode') { const c = value.indexOf('='); r.data.push(c < 0 ? encodeURIComponent(value) : `${c ? `${value.slice(0, c)}=` : ''}${encodeURIComponent(value.slice(c + 1))}`); }
      else if (kind === 'json') { r.data.push(value); r.headers.push(['Content-Type', 'application/json'], ['Accept', 'application/json']); }
      else if (kind === 'user') r.headers.push(['Authorization', `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(value)))}`]);
      else if (kind === 'agent') r.headers.push(['User-Agent', value]);
      else if (kind === 'referer') r.headers.push(['Referer', value]);
      else if (kind === 'cookie') r.headers.push(['Cookie', value]);
      else if (kind === 'url') r.url = value;
      else if (kind === 'form') { const c = value.indexOf('='); r.form.push([value.slice(0, c), value.slice(c + 1)]); }
    } else if (/^-[A-Za-z]+$/.test(a)) { if (a.includes('G')) get = true; if (a.includes('I')) r.method ||= 'HEAD'; if (a.includes('k')) r.notes.push('-k skips certificate checks. That is not carried over.'); }
    else if (a === '--get') get = true;
    else if (a === '--head') r.method ||= 'HEAD';
    else if (a === '--insecure') r.notes.push('--insecure skips certificate checks. That is not carried over.');
    else if (!a.startsWith('-')) r.url = a;
  }
  if (!r.url) throw new Error('There is no web address in this command.');
  if (!/^[a-z]+:\/\//i.test(r.url)) r.url = `http://${r.url}`;
  let body = r.data.length ? r.data.join('&') : '';
  if (get && body) { r.url += (r.url.includes('?') ? '&' : '?') + body; body = ''; }
  if (body && !r.headers.some(h => h[0].toLowerCase() === 'content-type')) r.headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
  r.method ||= body || r.form.length ? 'POST' : 'GET';
  return { method: r.method, url: r.url, headers: r.headers, body, form: r.form, notes: r.notes };
}
const shq = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
const q = s => JSON.stringify(String(s));
const isJson = s => { try { const v = JSON.parse(s); return v !== null && typeof v === 'object'; } catch { return false; } };
const headerObject = (h, indent) => `{\n${h.map(([k, v]) => `${indent}  ${q(k)}: ${q(v)}`).join(',\n')}\n${indent}}`;
export const writers = {
  curl: r => ['curl', ...(r.method !== 'GET' && !(r.method === 'POST' && (r.body || r.form?.length)) ? [`-X ${r.method}`] : []), shq(r.url), ...r.headers.map(([k, v]) => `-H ${shq(`${k}: ${v}`)}`), ...(r.body ? [`--data-raw ${shq(r.body)}`] : []), ...(r.form || []).map(([k, v]) => `-F ${shq(`${k}=${v}`)}`)].join(' \\\n  '),
  fetch: r => {
    const options = [`  method: ${q(r.method)}`, ...(r.headers.length ? [`  headers: ${headerObject(r.headers, '  ')}`] : []), ...(r.body ? [`  body: ${isJson(r.body) ? `JSON.stringify(${JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ')})` : q(r.body)}`] : []), ...(r.form?.length ? ['  body: form'] : [])];
    const form = r.form?.length ? `const form = new FormData();\n${r.form.map(([k, v]) => `form.append(${q(k)}, ${v.startsWith('@') ? `fileInput.files[0] /* ${v.slice(1)} */` : q(v)});`).join('\n')}\n\n` : '';
    return `${form}const response = await fetch(${q(r.url)}, {\n${options.join(',\n')}\n});\n\nif (!response.ok) throw new Error(\`Request failed: \${response.status}\`);\nconst data = await response.${r.method === 'HEAD' ? 'headers' : 'text()'};\nconsole.log(data);`;
  },
  axios: r => {
    const options = [`  method: ${q(r.method.toLowerCase())}`, `  url: ${q(r.url)}`, ...(r.headers.length ? [`  headers: ${headerObject(r.headers, '  ')}`] : []), ...(r.body ? [`  data: ${isJson(r.body) ? JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ') : q(r.body)}`] : [])];
    return `import axios from 'axios';\n\nconst response = await axios({\n${options.join(',\n')}\n});\n\nconsole.log(response.data);`;
  },
  httpie: r => ['http', ...(r.body ? [`--raw ${shq(r.body)}`] : []), ...(r.form?.length ? ['--multipart'] : []), `${r.method} ${shq(r.url)}`, ...r.headers.map(([k, v]) => shq(`${k}:${v}`)), ...(r.form || []).map(([k, v]) => shq(v.startsWith('@') ? `${k}@${v.slice(1)}` : `${k}=${v}`))].join(' \\\n  '),
  python: r => `import requests\n\nresponse = requests.request(\n    ${q(r.method)},\n    ${q(r.url)},\n${r.headers.length ? `    headers=${headerObject(r.headers, '    ')},\n` : ''}${r.body ? `    data=${q(r.body)}.encode(),\n` : ''}    timeout=30,\n)\nresponse.raise_for_status()\nprint(response.text)`,
};
const requestFields = [sel('method', 'Method', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], 'POST'), line('url', 'Address', 'https://api.example.com/items', { wide: true, mono: true }), area('headers', 'Headers, one per line', 'Content-Type: application/json\nAccept: application/json', { rows: 4 }), area('body', 'Body', '{ "name": "Tea", "price": 2.5 }', { rows: 5 })];
const requestFrom = v => ({ method: v.method, url: readUrl(v.url).href, headers: pairsFrom(v.headers, /:/), body: ['GET', 'HEAD'].includes(v.method) ? '' : v.body.trim(), form: [] });
const generator = (id, icon, name, desc, kind, file) => dev(id, icon, name, desc, { fields: requestFields, run: v => ({ text: writers[kind](requestFrom(v)), name: file }) });

/* references */
const STATUS = [
  [100, 'Continue', 'Go on and send the body.'], [101, 'Switching Protocols', 'The server is changing protocol, as for WebSockets.'], [102, 'Processing', 'Still working on it.'], [103, 'Early Hints', 'Headers sent ahead so the browser can preload.'],
  [200, 'OK', 'It worked.'], [201, 'Created', 'It worked and something new was made.'], [202, 'Accepted', 'Taken in, to be done later.'], [203, 'Non-Authoritative Information', 'Changed on the way by a go-between.'], [204, 'No Content', 'It worked and there is nothing to send back.'], [205, 'Reset Content', 'Clear the form that sent this.'], [206, 'Partial Content', 'Here is the part you asked for.'], [207, 'Multi-Status', 'Several results in one reply (WebDAV).'],
  [300, 'Multiple Choices', 'More than one version is available.'], [301, 'Moved Permanently', 'Use the new address from now on.'], [302, 'Found', 'Temporarily somewhere else.'], [303, 'See Other', 'Fetch the result from another address with GET.'], [304, 'Not Modified', 'Your cached copy is still good.'], [307, 'Temporary Redirect', 'Elsewhere for now; keep the same method.'], [308, 'Permanent Redirect', 'Moved for good; keep the same method.'],
  [400, 'Bad Request', 'The request is malformed.'], [401, 'Unauthorized', 'Sign in, or the credentials are wrong.'], [402, 'Payment Required', 'Reserved; some services use it for billing.'], [403, 'Forbidden', 'Understood, but you are not allowed.'], [404, 'Not Found', 'Nothing at this address.'], [405, 'Method Not Allowed', 'This address does not accept that method.'], [406, 'Not Acceptable', 'No version matches what you accept.'], [407, 'Proxy Authentication Required', 'Sign in to the proxy first.'], [408, 'Request Timeout', 'The request took too long to arrive.'], [409, 'Conflict', 'It clashes with the current state.'], [410, 'Gone', 'Removed on purpose and not coming back.'], [411, 'Length Required', 'Say how long the body is.'], [412, 'Precondition Failed', 'A condition in the headers was not met.'], [413, 'Content Too Large', 'The body is bigger than allowed.'], [414, 'URI Too Long', 'The address is too long.'], [415, 'Unsupported Media Type', 'That kind of content is not accepted.'], [416, 'Range Not Satisfiable', 'The requested part does not exist.'], [417, 'Expectation Failed', 'The Expect header cannot be met.'], [418, "I'm a teapot", 'A joke code from 1998.'], [421, 'Misdirected Request', 'Sent to a server that cannot answer it.'], [422, 'Unprocessable Content', 'Well formed, but the values are wrong.'], [423, 'Locked', 'The resource is locked.'], [425, 'Too Early', 'Risk of the request being replayed.'], [426, 'Upgrade Required', 'Switch to a newer protocol.'], [428, 'Precondition Required', 'The request must be conditional.'], [429, 'Too Many Requests', 'Slow down; you hit a rate limit.'], [431, 'Request Header Fields Too Large', 'The headers are too big.'], [451, 'Unavailable For Legal Reasons', 'Blocked for a legal reason.'],
  [500, 'Internal Server Error', 'Something broke on the server.'], [501, 'Not Implemented', 'The server does not support this.'], [502, 'Bad Gateway', 'A server upstream gave a bad reply.'], [503, 'Service Unavailable', 'Down or overloaded for now.'], [504, 'Gateway Timeout', 'A server upstream did not answer in time.'], [505, 'HTTP Version Not Supported', 'That HTTP version is refused.'], [506, 'Variant Also Negotiates', 'A server setup mistake.'], [507, 'Insufficient Storage', 'No room to store the result.'], [508, 'Loop Detected', 'The server went round in circles.'], [511, 'Network Authentication Required', 'Sign in to the network, as on public Wi-Fi.'],
];
const MIME = 'html,htm text/html|css text/css|js,mjs text/javascript|json application/json|map application/json|xml application/xml|txt,log text/plain|md text/markdown|csv text/csv|tsv text/tab-separated-values|ics text/calendar|vcf text/vcard|yaml,yml application/yaml|pdf application/pdf|zip application/zip|gz application/gzip|tar application/x-tar|7z application/x-7z-compressed|rar application/vnd.rar|bz2 application/x-bzip2|doc application/msword|docx application/vnd.openxmlformats-officedocument.wordprocessingml.document|xls application/vnd.ms-excel|xlsx application/vnd.openxmlformats-officedocument.spreadsheetml.sheet|ppt application/vnd.ms-powerpoint|pptx application/vnd.openxmlformats-officedocument.presentationml.presentation|odt application/vnd.oasis.opendocument.text|ods application/vnd.oasis.opendocument.spreadsheet|rtf application/rtf|epub application/epub+zip|jpg,jpeg image/jpeg|png image/png|gif image/gif|webp image/webp|avif image/avif|heic image/heic|svg image/svg+xml|ico image/vnd.microsoft.icon|bmp image/bmp|tif,tiff image/tiff|mp3 audio/mpeg|wav audio/wav|ogg,oga audio/ogg|opus audio/ogg|m4a audio/mp4|aac audio/aac|flac audio/flac|mid,midi audio/midi|weba audio/webm|mp4,m4v video/mp4|webm video/webm|ogv video/ogg|mov video/quicktime|avi video/x-msvideo|mkv video/matroska|mpeg,mpg video/mpeg|3gp video/3gpp|ts video/mp2t|m3u8 application/vnd.apple.mpegurl|woff font/woff|woff2 font/woff2|ttf font/ttf|otf font/otf|wasm application/wasm|bin,exe,dll application/octet-stream|sh application/x-sh|jar application/java-archive|apk application/vnd.android.package-archive|dmg application/x-apple-diskimage|iso application/x-iso9660-image|webmanifest application/manifest+json|jsonld application/ld+json|atom application/atom+xml|rss application/rss+xml|sql application/sql|toml application/toml'
  .split('|').map(r => { const [ext, type] = r.split(' '); return [ext.split(',').map(e => `.${e}`).join(', '), type]; });
const HEADERS = [
  ['Accept', 'Request', 'Kinds of content the client can take.'], ['Accept-Encoding', 'Request', 'Compression the client understands.'], ['Accept-Language', 'Request', 'Preferred languages.'], ['Authorization', 'Request', 'Credentials, such as a Bearer token.'], ['Cache-Control', 'Both', 'How and how long a reply may be cached.'], ['Connection', 'Both', 'Keep the connection open or close it.'], ['Content-Disposition', 'Response', 'Show inline or save as a file, with a name.'], ['Content-Encoding', 'Both', 'Compression applied to the body.'], ['Content-Length', 'Both', 'Size of the body in bytes.'], ['Content-Security-Policy', 'Response', 'Where scripts, styles and connections may come from.'], ['Content-Type', 'Both', 'What kind of content the body is.'], ['Cookie', 'Request', 'Cookies stored for this site.'], ['Set-Cookie', 'Response', 'Asks the browser to store a cookie.'], ['ETag', 'Response', 'A fingerprint of this version.'], ['If-None-Match', 'Request', 'Send only if the fingerprint changed.'], ['If-Modified-Since', 'Request', 'Send only if changed after this date.'], ['Last-Modified', 'Response', 'When the content last changed.'], ['Expires', 'Response', 'Older way to say when a copy goes stale.'], ['Host', 'Request', 'Which site is being asked for.'], ['Location', 'Response', 'Where a redirect or new item is.'], ['Origin', 'Request', 'Which site the request comes from.'], ['Referer', 'Request', 'The page that led here.'], ['Referrer-Policy', 'Response', 'How much of the address to pass on.'], ['User-Agent', 'Request', 'The program making the request.'], ['Vary', 'Response', 'Which request headers change the reply.'], ['Access-Control-Allow-Origin', 'Response', 'Which other sites may read the reply.'], ['Access-Control-Allow-Methods', 'Response', 'Methods allowed across sites.'], ['Access-Control-Allow-Headers', 'Response', 'Headers allowed across sites.'], ['Strict-Transport-Security', 'Response', 'Use HTTPS only for this site.'], ['X-Content-Type-Options', 'Response', 'nosniff stops the browser guessing types.'], ['X-Frame-Options', 'Response', 'Whether the page may be framed.'], ['Permissions-Policy', 'Response', 'Which browser features the page may use.'], ['Retry-After', 'Response', 'When to try again.'], ['Server', 'Response', 'Software that answered.'], ['Range', 'Request', 'Ask for part of a file.'], ['Content-Range', 'Response', 'Which part is being sent.'], ['Accept-Ranges', 'Response', 'Whether parts can be asked for.'], ['Allow', 'Response', 'Methods this address accepts.'], ['Age', 'Response', 'Seconds spent in a cache.'], ['Date', 'Both', 'When the message was made.'], ['Upgrade', 'Both', 'Ask to switch protocols.'], ['WWW-Authenticate', 'Response', 'How to sign in.'], ['X-Forwarded-For', 'Request', 'The client address as seen by a proxy.'], ['Link', 'Response', 'Related addresses, such as preloads.'], ['Transfer-Encoding', 'Both', 'How the body is framed, such as chunked.'], ['Idempotency-Key', 'Request', 'Lets a server ignore a repeated request.'],
];
const ASCII_NAMES = 'NUL SOH STX ETX EOT ENQ ACK BEL BS TAB LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FS GS RS US'.split(' ');
const ASCII = Array.from({ length: 128 }, (_, i) => [i, i.toString(16).toUpperCase().padStart(2, '0'), i.toString(8).padStart(3, '0'), i.toString(2).padStart(7, '0'), i < 32 ? ASCII_NAMES[i] : i === 127 ? 'DEL' : i === 32 ? 'space' : String.fromCharCode(i)]);

/* the visitor's own browser */
export function readAgent(ua) {
  const find = list => { for (const [name, re] of list) { const m = ua.match(re); if (m) return [name, (m[1] || '').replace(/_/g, '.')]; } return ['Unknown', '']; };
  const browser = find([['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/], ['Opera', /OPR\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/], ['Internet Explorer', /(?:MSIE |rv:)([\d.]+).*Trident|MSIE ([\d.]+)/], ['curl', /curl\/([\d.]+)/]]);
  const os = find([['Windows', /Windows NT ([\d.]+)/], ['iOS', /(?:iPhone|iPad|iPod).*?OS ([\d_]+)/], ['Android', /Android ([\d.]+)/], ['macOS', /Mac OS X ([\d_.]+)/], ['ChromeOS', /CrOS \S+ ([\d.]+)/], ['Linux', /Linux/]]);
  const engine = /Firefox\//.test(ua) ? 'Gecko' : /Trident/.test(ua) ? 'Trident' : /(Chrome|Edg|OPR)\//.test(ua) ? 'Blink' : /AppleWebKit/.test(ua) ? 'WebKit' : 'Unknown';
  const bot = /bot|crawl|spider|slurp|preview/i.test(ua);
  const kind = bot ? 'Robot' : /iPad|Tablet|Android(?!.*Mobile)/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Phone' : os[0] === 'Unknown' ? 'Unknown' : 'Computer';
  return [['Browser', browser.join(' ').trim()], ['System', os.join(' ').trim()], ['Engine', engine], ['Device', kind]];
}

export default [
  dev('cron-helper', 'calendar-clock', 'Cron expression helper', 'Read a cron line in plain English and see when it runs next.', {
    fields: [line('expression', 'Cron expression', '30 9 * * 1-5', { mono: true, wide: true })], help: 'Five parts: minute, hour, day of month, month, day of week. @daily and friends work too. Times are shown in your time zone.',
    run: v => { const runs = nextRuns(v.expression); return { headline: [sayCron(v.expression)], table: runs.length ? { head: ['Next runs'], rows: runs.map(d => [d.toLocaleString('en-GB', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })]), name: 'runs.csv' } : undefined, note: runs.length ? undefined : 'This never runs in the next nine years.' }; },
  }),
  reference('http-status', 'server', 'HTTP status codes', 'Look up what a status code means.', ['Code', 'Name', 'Meaning'], STATUS, '404 or timeout'),
  reference('mime-lookup', 'file-question', 'MIME type lookup', 'Find the content type for a file ending, or the reverse.', ['Endings', 'Content type'], MIME, '.webp or video'),
  reference('http-headers-reference', 'list', 'HTTP headers reference', 'Common headers and what each one does.', ['Header', 'Sent in', 'What it does'], HEADERS, 'cache or cookie'),
  reference('ascii-table', 'table', 'ASCII table', 'All 128 ASCII characters in four number systems.', ['Decimal', 'Hex', 'Octal', 'Binary', 'Character'], ASCII, '65, 41 or ESC', {
    run: ({ q }) => { const s = q.trim(); const rows = !s ? ASCII : ASCII.filter(r => r[4] === s || String(r[0]) === s || r[1] === s.toUpperCase() || (s.length > 1 && r[4].toLowerCase() === s.toLowerCase())); return rows.length ? { table: { head: ['Decimal', 'Hex', 'Octal', 'Binary', 'Character'], rows, name: 'ascii.csv' } } : { note: 'Nothing matches that search.' }; },
  }),
  dev('user-agent', 'scan-search', 'User agent reader', 'Work out the browser and system behind a user agent string.', {
    fields: [area('text', 'User agent', () => typeof navigator === 'undefined' ? '' : navigator.userAgent, { rows: 5 })], help: 'Starts with your own. These strings can be faked and many browsers now blur versions.',
    run: v => { const ua = v.text.trim(); if (!ua) return { note: 'Paste a user agent string.' }; return { rows: readAgent(ua) }; },
  }),
  dev('browser-info', 'app-window', 'Browser information', 'What your browser tells websites about itself.', {
    fields: [], button: 'Read again', browserOnly: true, stack: true,
    run: () => {
      const n = navigator, rows = [...readAgent(n.userAgent), ['Window size', `${innerWidth} × ${innerHeight}`], ['Screen size', `${screen.width} × ${screen.height}`], ['Pixel ratio', devicePixelRatio], ['Colour depth', `${screen.colorDepth} bit`], ['Languages', n.languages?.join(', ') || n.language], ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone], ['Processor threads', n.hardwareConcurrency ?? 'not shared'], ['Memory hint', n.deviceMemory ? `${n.deviceMemory} GB or more` : 'not shared'], ['Touch points', n.maxTouchPoints], ['Online', n.onLine ? 'yes' : 'no'], ['Cookies allowed', n.cookieEnabled ? 'yes' : 'no'], ['Prefers dark', matchMedia('(prefers-color-scheme: dark)').matches ? 'yes' : 'no'], ['Reduced motion', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'yes' : 'no'], ['User agent', n.userAgent]];
      return { rows, text: rows.map(r => `${r[0]}: ${r[1]}`).join('\n'), name: 'browser.txt' };
    },
  }),
  dev('keyboard-tester', 'keyboard', 'Keyboard tester', 'Press keys and see exactly what the browser receives.', {
    mount: root => {
      const big = el('div', { class: 'keycap', 'data-key': true }, 'Press any key');
      const rows = el('tbody'), held = new Set(), seen = new Set(), count = el('p', { class: 'hint' });
      const area = el('section', { class: 'box', tabindex: '0', 'aria-label': 'Key capture area' }, big, count, el('div', { class: 'scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, ...['Key', 'Code', 'Held with', 'Event'].map(h => el('th', {}, h)))), rows)), el('p', { class: 'hint' }, 'Some shortcuts belong to your system or browser and never reach the page. Press Tab twice to leave.'));
      let lastTab = false;
      const note = e => {
        if (e.target.closest?.('dialog, header')) return;
        if (!(e.key === 'Tab' && lastTab)) e.preventDefault();
        if (e.type === 'keydown') { lastTab = e.key === 'Tab'; held.add(e.code); seen.add(e.code); } else held.delete(e.code);
        big.textContent = e.key === ' ' ? 'Space' : e.key;
        count.textContent = `${plural(seen.size, 'different key')} seen, ${held.size} held now`;
        const mods = ['ctrlKey', 'shiftKey', 'altKey', 'metaKey'].filter(m => e[m]).map(m => m.replace('Key', '')).join(' + ');
        rows.prepend(el('tr', {}, ...[big.textContent, e.code, mods, e.type].map(c => el('td', {}, c))));
        while (rows.children.length > 30) rows.lastChild.remove();
      };
      document.addEventListener('keydown', note); document.addEventListener('keyup', note);
      root.append(area);
    },
  }),

  dev('url-parser', 'link', 'URL parser', 'Take a web address apart piece by piece.', {
    fields: [area('text', 'Address', 'https://user@shop.example.com:8443/tea/green?size=large&tag=a&tag=b#reviews', { rows: 4 })],
    run: v => { const u = readUrl(v.text), query = [...u.searchParams]; return { rows: [['Protocol', u.protocol.replace(':', '')], ...(u.username ? [['User name', u.username]] : []), ...(u.password ? [['Password', u.password]] : []), ['Host', u.hostname], ['Port', u.port || 'default'], ['Path', u.pathname], ...(u.hash ? [['Fragment', u.hash.slice(1)]] : []), ['Origin', u.origin]], table: query.length ? { head: ['Parameter', 'Value'], rows: query, name: 'query.csv' } : undefined }; },
  }),
  code('url-cleaner', 'eraser', 'URL cleaner', 'Strip tracking tags from links before you share them.', 'https://example.com/post?id=7&utm_source=news&fbclid=abc123\nhttps://youtu.be/dQw4w9WgXcQ?si=xyz&t=42', s => { const done = lines(s).filter(l => l.trim()).map(l => clean(l)); return { rows: [['Tags removed', done.reduce((a, d) => a + d.removed.length, 0)], ...(done.some(d => d.removed.length) ? [['Which', [...new Set(done.flatMap(d => d.removed))].join(', ')]] : [])], text: done.map(d => d.url).join('\n') }; }, { label: 'Links, one per line' }),
  code('utm-cleaner', 'brush-cleaning', 'UTM remover', 'Remove only the utm_ campaign tags from links.', 'https://example.com/?page=2&utm_source=mail&utm_medium=email', s => { const done = lines(s).filter(l => l.trim()).map(l => clean(l, { utmOnly: true })); return { rows: [['Tags removed', done.reduce((a, d) => a + d.removed.length, 0)]], text: done.map(d => d.url).join('\n') }; }, { label: 'Links, one per line' }),
  dev('utm-builder', 'tags', 'UTM link builder', 'Add campaign tags to a link without typos.', {
    fields: [line('url', 'Page address', 'https://example.com/offer', { wide: true }), line('source', 'Source', 'newsletter'), line('medium', 'Medium', 'email'), line('campaign', 'Campaign', 'spring sale'), line('term', 'Term (optional)'), line('content', 'Content (optional)')],
    run: v => { const u = readUrl(v.url); const missing = ['source', 'medium', 'campaign'].filter(k => !v[k].trim()); for (const k of ['source', 'medium', 'campaign', 'term', 'content']) if (v[k].trim()) u.searchParams.set(`utm_${k}`, v[k].trim()); else u.searchParams.delete(`utm_${k}`); return { text: u.href, note: missing.length ? `Most reports expect ${missing.join(', ')} too.` : undefined }; },
  }),
  dev('query-string-builder', 'list-plus', 'Query string builder', 'Turn name=value lines into a correctly escaped query string.', {
    fields: [line('base', 'Address (optional)', 'https://example.com/search', { wide: true }), area('pairs', 'One name=value per line', 'q=green tea\npage=2\ntag=a&b', { rows: 7 }), check('plus', 'Write spaces as +')],
    run: v => { const enc = s => v.plus ? encodeURIComponent(s).replace(/%20/g, '+') : encodeURIComponent(s); const query = pairsFrom(v.pairs, /=/).map(([k, val]) => `${enc(k)}=${enc(val)}`).join('&'); if (!v.base.trim()) return query; const u = readUrl(v.base); const [head, hash] = u.href.split('#'); return `${head}${query ? (head.includes('?') ? '&' : '?') : ''}${query}${hash ? `#${hash}` : ''}`; },
  }),
  code('query-string-parser', 'list-tree', 'Query string parser', 'Read a query string as a table or JSON.', 'https://example.com/?q=green+tea&page=2&tag=a&tag=b%26c', s => { const pairs = readQuery(s); if (!pairs.length) return { note: 'No parameters found.' }; const object = {}; for (const [k, v] of pairs) { if (!Object.hasOwn(object, k)) object[k] = v; else object[k] = [].concat(object[k], v); } return { table: { head: ['Name', 'Value'], rows: pairs }, text: JSON.stringify(object, null, 2), name: 'query.json' }; }, { label: 'Address or query string' }),

  dev('http-client', 'send', 'HTTP request sender', 'Send a request from your browser and read the reply.', {
    fields: [sel('method', 'Method', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], 'GET'), line('url', 'Address', 'https://httpbin.org/get', { wide: true, mono: true }), area('headers', 'Headers, one per line', 'Accept: application/json', { rows: 4 }), area('body', 'Body', '', { rows: 5 })],
    button: 'Send request', manual: true, browserOnly: true,
    help: 'This one tool does connect to another server: the one you type. Your browser only shows replies from servers that allow it (CORS).',
    run: async v => {
      const r = requestFrom(v);
      if (!/^https?:$/.test(new URL(r.url).protocol)) throw new Error('Only http and https addresses can be requested.');
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000), began = performance.now();
      try {
        const res = await fetch(r.url, { method: r.method, headers: r.headers, body: r.body || undefined, signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
        const text = await res.text();
        let shown = text; try { shown = JSON.stringify(JSON.parse(text), null, 2); } catch {}
        return { rows: [['Status', `${res.status} ${res.statusText}`], ['Time', `${Math.round(performance.now() - began)} ms`], ['Size', `${new Blob([text]).size} bytes`]], table: { head: ['Reply header', 'Value'], rows: [...res.headers] }, text: shown.slice(0, 200000), name: 'reply.txt' };
      } catch (e) { throw new Error(e.name === 'AbortError' ? 'No reply after 30 seconds.' : 'The request did not go through. The address may be wrong, you may be offline, or the server does not allow requests from web pages (CORS).'); }
      finally { clearTimeout(timer); }
    },
  }),
  code('curl-converter', 'repeat', 'cURL converter', 'Turn a curl command into fetch, Axios, Python or HTTPie.', "curl -X POST 'https://api.example.com/items' \\\n  -H 'Content-Type: application/json' \\\n  -d '{\"name\":\"Tea\"}'", (s, v) => { const r = readCurl(s); return { text: writers[v.to](r), name: v.to === 'python' ? 'request.py' : v.to === 'httpie' ? 'request.sh' : 'request.js', note: r.notes.join(' ') || undefined }; }, { label: 'curl command', fields: [sel('to', 'Turn into', [['fetch', 'JavaScript fetch'], ['axios', 'Axios'], ['python', 'Python requests'], ['httpie', 'HTTPie']])] }),
  generator('curl-generator', 'terminal', 'cURL command builder', 'Fill in a request and copy the curl command.', 'curl', 'request.sh'),
  generator('fetch-generator', 'braces', 'fetch code builder', 'Fill in a request and copy the JavaScript fetch call.', 'fetch', 'request.js'),
  generator('axios-generator', 'braces', 'Axios code builder', 'Fill in a request and copy the Axios call.', 'axios', 'request.js'),
  generator('httpie-generator', 'terminal', 'HTTPie command builder', 'Fill in a request and copy the HTTPie command.', 'httpie', 'request.sh'),
];
