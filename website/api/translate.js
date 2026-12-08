// The online translator's helper. The page calls this same-origin address, never Google directly,
// so the key stays in the host's settings (GOOGLE_TRANSLATE_KEY) and the page's security rule stays strict.
// Nothing is logged or stored: the text goes to Google Cloud Translation and the answer comes back.
import { isLanguage, ONLINE_LIMIT, ONLINE_LINES } from '../src/assets/js/translate-langs.js';

const GOOGLE = 'https://translation.googleapis.com/language/translate/v2';
// Google's codes differ from the page's for one language here.
const google = code => code === 'zh' ? 'zh-CN' : code;
const back = code => code === 'zh-CN' ? 'zh' : String(code || '').split('-')[0] || null;

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// Everything the helper does, with the key and the network passed in so it can be tested.
export async function translate(request, key, send = fetch) {
  if (request.method !== 'POST') return reply(405, { error: 'post-only' });
  // Only this site's own pages may use it, so nobody else can spend the key.
  const origin = request.headers.get('origin');
  let from = null;
  try { from = origin && new URL(origin).host; } catch {}
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!from || !host || from !== host) return reply(403, { error: 'wrong-origin' });
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return reply(415, { error: 'json-only' });

  let body;
  try { body = JSON.parse(await request.text()); } catch { return reply(400, { error: 'bad-request' }); }
  const { lines, target, source } = body || {};
  if (!Array.isArray(lines) || !lines.length || lines.length > ONLINE_LINES || !lines.every(l => typeof l === 'string' && l.trim())) return reply(400, { error: 'bad-lines' });
  if (lines.reduce((n, l) => n + l.length, 0) > ONLINE_LIMIT) return reply(413, { error: 'too-long' });
  if (!isLanguage(target) || (source !== undefined && !isLanguage(source))) return reply(400, { error: 'bad-language' });
  if (!key) return reply(503, { error: 'not-set-up' });

  let res;
  try {
    res = await send(`${GOOGLE}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: lines, target: google(target), ...(source ? { source: google(source) } : {}), format: 'text' }),
      signal: AbortSignal.timeout(20000),
    });
  } catch { return reply(502, { error: 'unreachable' }); }
  if (!res.ok) return reply(502, { error: res.status === 403 || res.status === 400 ? 'key-refused' : 'failed' });
  let data;
  try { data = (await res.json()).data; } catch { return reply(502, { error: 'failed' }); }
  const out = data?.translations;
  if (!Array.isArray(out) || out.length !== lines.length) return reply(502, { error: 'failed' });
  return reply(200, { lines: out.map(t => String(t.translatedText ?? '')), detected: back(out[0].detectedSourceLanguage) });
}

export default { fetch: request => translate(request, process.env.GOOGLE_TRANSLATE_KEY) };
