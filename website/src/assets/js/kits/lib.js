// Outside libraries. The browser loads the copy served by this site (see build.mjs);
// tests running in Node load the installed package.
const node = { marked: 'marked', turndown: 'turndown', katex: 'katex', yaml: 'js-yaml', sql: 'sql-formatter', qr: 'qrcode-generator', jsqr: 'jsqr', pdflib: 'pdf-lib', fflate: 'fflate', words: '@scure/bip39/wordlists/english.js', fontkit: '@pdf-lib/fontkit', mediabunny: 'mediabunny' };
const served = { pdflib: 'pdf-lib' };

export async function lib(name) {
  const m = typeof window === 'undefined' ? await import(node[name]) : await import(`../../vendor/${served[name] || name}.js`);
  return m.default ?? m;
}
