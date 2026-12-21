// Writes the whole static site into dist/. No framework: node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { categories, tools, liveCategories } from './src/registry.mjs';
import * as L from './src/layout.mjs';

const here = path.dirname(new URL(import.meta.url).pathname).replace(/%20/g, ' ');
const at = (...p) => path.join(here, ...p);
const out = (rel, data) => { const f = at('dist', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const copy = (from, to) => { fs.mkdirSync(path.dirname(at('dist', to)), { recursive: true }); fs.cpSync(at(from), at('dist', to), { recursive: true }); };

fs.rmSync(at('dist'), { recursive: true, force: true });
copy('src/assets', 'assets');

// Libraries are served from this site, so the browser never talks to anyone else.
const vendor = {
  'pdf-lib/dist/pdf-lib.esm.min.js': 'pdf-lib.js',
  'pdfjs-dist/build/pdf.min.mjs': 'pdfjs/pdf.min.mjs',
  'pdfjs-dist/build/pdf.worker.min.mjs': 'pdfjs/pdf.worker.min.mjs',
  'pdfjs-dist/cmaps': 'pdfjs/cmaps',
  'pdfjs-dist/standard_fonts': 'pdfjs/standard_fonts',
  'fflate/esm/browser.js': 'fflate.js',
  'exifr/dist/full.esm.mjs': 'exifr.js',
  'marked/lib/marked.esm.js': 'marked.js',
  'turndown/lib/turndown.browser.es.js': 'turndown.js',
  'katex/dist/katex.mjs': 'katex.js',
  'js-yaml/dist/js-yaml.mjs': 'yaml.js',
  'qrcode-generator/dist/qrcode.mjs': 'qr.js',
  '@scure/bip39/wordlists/english.js': 'words.js',
  'gifenc/dist/gifenc.esm.js': 'gifenc.js',
  'mediabunny/dist/bundles/mediabunny.min.mjs': 'mediabunny.js',
  '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2': 'fonts/figtree.woff2',
  '@fontsource-variable/figtree/files/figtree-latin-ext-wght-normal.woff2': 'fonts/figtree-ext.woff2',
  '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2': 'fonts/bricolage.woff2',
  '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2': 'fonts/bricolage-ext.woff2',
  '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2': 'fonts/jetbrains.woff2',
};
for (const [from, to] of Object.entries(vendor)) copy(`node_modules/${from}`, `assets/vendor/${to}`);
// These ship only the older script format, so they get a module wrapper.
for (const [from, to] of [['sql-formatter/dist/sql-formatter.min.js', 'sql.js'], ['jsqr/dist/jsQR.js', 'jsqr.js'], ['@pdf-lib/fontkit/dist/fontkit.umd.min.js', 'fontkit.js']])
  out(`assets/vendor/${to}`, `const module = { exports: {} }; const exports = module.exports;\n${fs.readFileSync(at('node_modules', from), 'utf8').replace(/^\/\/# sourceMappingURL=.*$/m, '')}\nexport default module.exports;\n`);
// MIT packages that ship no licence file get the licence text written for them.
const notices = {
  'qrcode-generator': 'Copyright (c) 2009 Kazuhiko Arase',
  '@pdf-lib/fontkit': 'Copyright (c) Devon Govett (fontkit) and Andrew Dillon (@pdf-lib/fontkit)',
};
const mit = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;
for (const pkg of Object.keys(JSON.parse(fs.readFileSync(at('package.json'))).dependencies)) {
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE'].find(f => fs.existsSync(at('node_modules', pkg, f)));
  const to = `assets/vendor/licences/${pkg.replace('/', '-')}.txt`;
  if (file) copy(`node_modules/${pkg}/${file}`, to);
  else if (notices[pkg]) out(to, `${pkg}\nMIT License\n${notices[pkg]}\n\n${mit}`);
  else throw new Error(`No licence text for ${pkg}`);
}

out('index.html', L.home());
out('tools/index.html', L.allTools());
for (const c of liveCategories) out(`${c.id}/index.html`, L.categoryPage(c));
for (const t of tools) out(`tools/${t.id}/index.html`, L.toolPage(t));
out('recent/index.html', L.libraryPage('recent'));
out('favorites/index.html', L.libraryPage('favorites'));
out('settings/index.html', L.settingsPage());
out('privacy/index.html', L.privacyPage());
out('faq/index.html', L.faqPage());
out('contact/index.html', L.contactPage());
out('404.html', L.notFound());

const kind = id => categories.find(c => c.id === id);
out('assets/tools.json', JSON.stringify(tools.map(t => ({ id: t.id, cat: t.cat, catName: kind(t.cat).name, hue: kind(t.cat).hue, icon: t.icon, name: t.name, desc: t.desc, accept: t.accept, keywords: t.keywords }))));
out('assets/icons.json', JSON.stringify(Object.fromEntries([...new Set(tools.map(t => t.icon))].map(n => [n, L.icon(n)]))));
out('manifest.webmanifest', JSON.stringify({ name: 'Simply Sorted', short_name: 'Sorted', start_url: '/', display: 'standalone', background_color: '#E8EEE3', theme_color: '#E8EEE3', icons: [{ src: '/assets/img/logo-180.png?v=2', sizes: '180x180', type: 'image/png' }, { src: '/assets/img/logo-512.png?v=2', sizes: '512x512', type: 'image/png' }] }));
out('robots.txt', 'User-agent: *\nAllow: /\n');
out('llms.txt', `# Simply Sorted\n\nFree tools that run in the browser. Nothing is uploaded.\n\n${liveCategories.map(c => `## ${c.name}\n${tools.filter(t => t.cat === c.id).map(t => `- [${t.name}](/tools/${t.id}/): ${t.desc}`).join('\n')}`).join('\n\n')}\n`);

console.log(`Built ${tools.length} tools into dist/`);
