// The languages the translator offers, and the small pure helpers around them.
// Shared by the tool page and the online helper in api/, so it must not touch the page.

// [code, English name, name in its own writing, writes right to left]
const LIST = [
  ['hi', 'Hindi', 'हिन्दी'],
  ['mr', 'Marathi', 'मराठी'],
  ['gu', 'Gujarati', 'ગુજરાતી'],
  ['bn', 'Bengali', 'বাংলা'],
  ['ta', 'Tamil', 'தமிழ்'],
  ['te', 'Telugu', 'తెలుగు'],
  ['kn', 'Kannada', 'ಕನ್ನಡ'],
  ['ml', 'Malayalam', 'മലയാളം'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ'],
  ['ur', 'Urdu', 'اردو', true],
  ['ne', 'Nepali', 'नेपाली'],
  ['en', 'English', 'English'],
  ['es', 'Spanish', 'Español'],
  ['fr', 'French', 'Français'],
  ['de', 'German', 'Deutsch'],
  ['pt', 'Portuguese', 'Português'],
  ['it', 'Italian', 'Italiano'],
  ['ar', 'Arabic', 'العربية', true],
  ['zh', 'Chinese', '中文'],
  ['ja', 'Japanese', '日本語'],
  ['ko', 'Korean', '한국어'],
  ['ru', 'Russian', 'Русский'],
];

export const LANGUAGES = LIST.map(([code, english, own, rtl]) => ({ code, english, own, rtl: !!rtl }));
export const INDIAN = new Set(['hi', 'mr', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'ur', 'ne']);
export const DEFAULT_TARGETS = ['hi', 'mr', 'gu'];
export const language = code => LANGUAGES.find(l => l.code === code);
export const isLanguage = code => LANGUAGES.some(l => l.code === code);

// The most text sent to the online helper in one go, and the most lines.
export const ONLINE_LIMIT = 5000;
export const ONLINE_LINES = 200;

// A best guess from the writing system alone, for when the browser cannot detect a language.
// Several languages share a script, so the answer is the commonest one and the person can change it.
const SCRIPTS = [
  ['gu', /[઀-૿]/u], ['pa', /[਀-੿]/u], ['bn', /[ঀ-৿]/u], ['ta', /[஀-௿]/u],
  ['te', /[ఀ-౿]/u], ['kn', /[ಀ-೿]/u], ['ml', /[ഀ-ൿ]/u],
  ['hi', /[ऀ-ॿ]/u], ['ar', /[؀-ۿݐ-ݿ]/u],
  ['ja', /[぀-ヿ]/u], ['ko', /[가-힯ᄀ-ᇿ]/u], ['zh', /[一-鿿]/u], ['ru', /[Ѐ-ӿ]/u],
];
// Returns { code, sure }: sure is false when other languages share the script.
export function guessLanguage(text) {
  const sample = String(text || '').slice(0, 2000);
  const counts = SCRIPTS.map(([code, re]) => [code, (sample.match(new RegExp(re.source, 'gu')) || []).length]);
  const latin = (sample.match(/\p{Script=Latin}/gu) || []).length;
  const best = counts.sort((a, b) => b[1] - a[1])[0];
  if (best[1] > 0 && best[1] >= latin / 4) return { code: best[0], sure: !['hi', 'ar', 'zh'].includes(best[0]) };
  return latin > 0 ? { code: 'en', sure: false } : null;
}

// Splits text into lines and remembers which are blank, so the layout of an invitation survives.
export const toLines = text => String(text || '').replace(/\r\n?/g, '\n').split('\n');
export const hasWords = line => /[\p{L}\p{N}]/u.test(line);

// Puts translated lines back among the blank ones.
export function joinLines(source, translated) {
  let next = 0;
  return source.map(line => hasWords(line) ? translated[next++] ?? '' : line).join('\n');
}

// The request body for the online helper, checked the same way here and on the server.
export function onlineRequest(text, target, source) {
  const lines = toLines(text).filter(hasWords);
  if (!lines.length) throw new Error('Type or paste some text first.');
  if (!isLanguage(target)) throw new Error('That language is not offered.');
  if (lines.length > ONLINE_LINES) throw new Error(`That is more than ${ONLINE_LINES} lines. Translate it in parts.`);
  if (lines.join('').length > ONLINE_LIMIT) throw new Error(`The online translator takes up to ${ONLINE_LIMIT} characters at a time. Translate it in parts.`);
  return { lines, target, ...(source && isLanguage(source) ? { source } : {}) };
}
