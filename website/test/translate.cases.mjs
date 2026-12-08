// The translator: language guessing, line handling and the online helper (with Google faked).
import { translate } from '../api/translate.js';
import { guessLanguage, joinLines, toLines, onlineRequest, ONLINE_LIMIT, ONLINE_LINES } from '../src/assets/js/translate-langs.js';

export default async ({ test, assert }) => {
  const ask = (body, { method = 'POST', origin = 'http://site.test', host = 'site.test', type = 'application/json' } = {}) => new Request('http://site.test/api/translate', {
    method, headers: { ...(origin ? { Origin: origin } : {}), Host: host, 'Content-Type': type }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const google = (translated, seen = []) => async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return new Response(JSON.stringify({ data: { translations: translated } }), { status: 200 }); };
  const status = async (request, key = 'k', send) => (await translate(request, key, send)).status;
  const body = async res => (await res).json();

  await test('translator: letters name the language', () => {
    assert.equal(guessLanguage('તમારું સ્વાગત છે').code, 'gu');
    assert.equal(guessLanguage('आपका स्वागत है').code, 'hi');
    assert.equal(guessLanguage('आपका स्वागत है').sure, false);
    assert.equal(guessLanguage('আপনাকে স্বাগতম').code, 'bn');
    assert.equal(guessLanguage('You are invited').code, 'en');
    assert.equal(guessLanguage('12 34 !!'), null);
    assert.equal(guessLanguage('You are invited to the मराठी wedding of Asha and Ravi').code, 'en');
  });
  await test('translator: blank lines survive', () => {
    const lines = toLines('Hello\n\nDate: 14 Feb\r\nBye');
    assert.equal(joinLines(lines, ['नमस्कार', 'तारीख', 'निरोप']), 'नमस्कार\n\nतारीख\nनिरोप');
  });
  await test('translator: request is checked before sending', () => {
    assert.deepEqual(onlineRequest('Hi\n\nthere', 'mr'), { lines: ['Hi', 'there'], target: 'mr' });
    assert.deepEqual(onlineRequest('Hi', 'mr', 'en'), { lines: ['Hi'], target: 'mr', source: 'en' });
    assert.throws(() => onlineRequest('   ', 'mr'), /some text/);
    assert.throws(() => onlineRequest('Hi', 'xx'), /not offered/);
    assert.throws(() => onlineRequest('a'.repeat(ONLINE_LIMIT + 1), 'mr'), /characters/);
    assert.throws(() => onlineRequest(Array(ONLINE_LINES + 1).fill('a').join('\n'), 'mr'), /lines/);
  });
  await test('translator helper: translates and reports the language it found', async () => {
    const seen = [];
    const res = await translate(ask({ lines: ['Hello', 'Bye'], target: 'zh' }), 'secret', google([{ translatedText: '你好', detectedSourceLanguage: 'en' }, { translatedText: '再见' }], seen));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { lines: ['你好', '再见'], detected: 'en' });
    assert.equal(seen[0].body.target, 'zh-CN');
    assert.equal(seen[0].body.format, 'text');
    assert.equal(seen[0].url, 'https://translation.googleapis.com/language/translate/v2?key=secret');
    assert.ok(!seen[0].init.body.includes('secret'), 'the key stays out of the body');
  });
  await test('translator helper: says so when no key is set', async () => {
    const res = await translate(ask({ lines: ['Hi'], target: 'hi' }), '', () => assert.fail('must not call Google'));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'not-set-up');
  });
  await test('translator helper: refuses what it should', async () => {
    const never = () => assert.fail('must not call Google');
    assert.equal(await status(ask({}, { method: 'GET' }), 'k', never), 405);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi' }, { origin: 'https://other.example' }), 'k', never), 403);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi' }, { origin: '' }), 'k', never), 403);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi' }, { type: 'text/plain' }), 'k', never), 415);
    assert.equal(await status(ask('{nope'), 'k', never), 400);
    assert.equal(await status(ask({ lines: [], target: 'hi' }), 'k', never), 400);
    assert.equal(await status(ask({ lines: ['Hi', ''], target: 'hi' }), 'k', never), 400);
    assert.equal(await status(ask({ lines: [5], target: 'hi' }), 'k', never), 400);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'tlh' }), 'k', never), 400);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi', source: 'tlh' }), 'k', never), 400);
    assert.equal(await status(ask({ lines: ['a'.repeat(ONLINE_LIMIT + 1)], target: 'hi' }), 'k', never), 413);
  });
  await test('translator helper: survives Google failing', async () => {
    const fail = async () => new Response('{}', { status: 500 });
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi' }), 'k', fail), 502);
    const refused = async () => new Response('{}', { status: 403 });
    assert.equal((await body(translate(ask({ lines: ['Hi'], target: 'hi' }), 'k', refused))).error, 'key-refused');
    const down = async () => { throw new Error('offline'); };
    assert.equal((await body(translate(ask({ lines: ['Hi'], target: 'hi' }), 'k', down))).error, 'unreachable');
    const short = google([]);
    assert.equal(await status(ask({ lines: ['Hi'], target: 'hi' }), 'k', short), 502);
  });
};
