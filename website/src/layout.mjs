import fs from 'node:fs';
import { categories, tools, toolsIn, liveCategories } from './registry.mjs';

const root = new URL('..', import.meta.url);
const iconCache = new Map();
export function icon(name, cls = '') {
  if (!iconCache.has(name)) {
    const svg = fs.readFileSync(new URL(`node_modules/lucide-static/icons/${name}.svg`, root), 'utf8');
    iconCache.set(name, svg.replace(/<!--.*?-->\s*/s, '').replace(/class="[^"]*"/, '').replace(/\s*\n\s*/g, ' '));
  }
  return iconCache.get(name).replace('<svg', `<svg class="icon ${cls}" aria-hidden="true" focusable="false"`);
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const REPO = 'https://github.com/Vedant-Sakade/SimplySorted';
// Where reports from visitors go. Shown on the site, so it is public.
// The page people can use to say thanks.
const SUPPORT = 'https://buymeacoffee.com/vedantsakade';
const EMAIL = 'vedant.sakde@gmail.com';
const mail = (subject, body) => `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&amp;body=${encodeURIComponent(body)}` : ''}`;
const REPORT = tool => `Tool: ${tool}\n\nWhat I did:\n\nWhat happened:\n`;
const category = id => categories.find(c => c.id === id);

const navLink = (href, label, here) => `<a href="${href}"${here === href ? ' aria-current="page"' : ''}>${label}</a>`;

export function page({ path, title, description, body, scripts = [], noindex = false }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Simply Sorted">
<link rel="icon" href="/assets/img/logo-96.png?v=3">
<link rel="apple-touch-icon" href="/assets/img/logo-180.png?v=2">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/assets/vendor/fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/js/theme.js"></script>
<link rel="stylesheet" href="/assets/css/site.css">
<script type="module" src="/assets/js/app.js"></script>
${scripts.map(s => `<script type="module" src="${s}"></script>`).join('\n')}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="/"><i class="mark"><img src="/assets/img/logo.svg?v=3" width="40" height="40" alt=""><img class="mark-hot" src="/assets/img/logo-yellow.svg?v=3" width="40" height="40" alt=""></i><span>Simply Sorted</span></a>
  <button class="finder" type="button" data-search>${icon('search')}<span>Search ${tools.length} tools</span><kbd data-mod>Ctrl K</kbd></button>
  <nav class="links" aria-label="Main">${navLink('/tools/', 'All tools', path)}${navLink('/favorites/', 'Favorites', path)}${navLink('/recent/', 'Recent', path)}</nav>
  <a class="icon-button" href="/settings/" aria-label="Settings"${path === '/settings/' ? ' aria-current="page"' : ''}>${icon('settings')}</a>
  <button class="icon-button" type="button" data-theme-toggle aria-label="Switch between light and dark">${icon('sun', 'only-dark')}${icon('moon', 'only-light')}</button>
</header>
<main id="main">
${body}
</main>
<footer class="footer">
  <div class="spectrum" aria-hidden="true">${liveCategories.map(c => `<i data-hue="${c.hue}"></i>`).join('')}</div>
  <div class="footer-inner">
    <div>
      <p><strong>Simply Sorted.</strong> Your files and text stay in your browser.</p>
      <p class="support">Free to use, with no ads. If it saved you time, you can say thanks. <a class="support-button" href="${SUPPORT}" target="_blank" rel="noopener noreferrer">${icon('coffee')}<span>Buy me a coffee</span></a></p>
    </div>
    <nav aria-label="About"><a href="/privacy/">Privacy</a><a href="${REPO}">Source code</a><a href="/contact/">Report a problem</a></nav>
  </div>
</footer>
</body>
</html>
`;
}

export const card = t => `<li class="card" data-hue="${category(t.cat).hue}" data-tool="${t.id}"><a href="/tools/${t.id}/"><i class="swatch">${icon(t.icon)}</i><span class="card-name">${esc(t.name)}</span><span class="card-desc">${esc(t.desc)}</span></a></li>`;
const grid = (list, cls = '') => `<ul class="grid${cls}">${list.map(card).join('')}</ul>`;
const chips = here => `<ul class="chips" aria-label="Categories">${liveCategories.map(c => `<li data-hue="${c.hue}"><a href="/${c.id}/"${here === c.id ? ' aria-current="page"' : ''}>${c.name}</a></li>`).join('')}</ul>`;

// Shown on the home page. Ids that are not built yet are simply skipped.
const STARTERS = ['image-compress', 'pdf-merge', 'json-formatter', 'word-counter', 'qr-generator', 'password-generator', 'unit-converter', 'case-converter', 'image-resize', 'percentage-calculator', 'pdf-split', 'color-tools'];

// The coloured folders behind the drop box on the home page.
const TABS = ['images', 'pdf', 'data', 'files', 'business'];
const tabs = () => `<ul class="tabs" aria-label="Common kinds">${TABS.map(category).map((c, i) => `<li data-hue="${c.hue}" style="--i:${i}"><a href="/${c.id}/">${icon(c.icon)}<span>${c.name}</span></a></li>`).join('')}</ul>`;

// Two moving rows of tool names: the first and second tool of every family that is not already a starter.
function ribbon() {
  const row = n => {
    const list = liveCategories.map(c => toolsIn(c.id).filter(t => !STARTERS.includes(t.id))[n]).filter(Boolean);
    const items = copy => list.map(t => `<li data-hue="${category(t.cat).hue}"><a href="/tools/${t.id}/"${copy ? ' tabindex="-1"' : ''}>${icon(t.icon)}${esc(t.name)}</a></li>`).join('');
    return `<div class="ribbon-row"><ul>${items(false)}</ul><ul aria-hidden="true">${items(true)}</ul></div>`;
  };
  return `<div class="ribbon" role="group" aria-label="A few of the tools">
  <div class="ribbon-view">${row(0)}${row(1)}</div>
  <button class="icon-button" type="button" data-ribbon aria-pressed="false" aria-label="Pause the moving list">${icon('pause', 'when-moving')}${icon('play', 'when-paused')}</button>
</div>`;
}

export function home() {
  const starters = STARTERS.map(id => tools.find(t => t.id === id)).filter(Boolean).slice(0, 8);
  return page({
    path: '/', title: 'Simply Sorted: everyday tools that run in your browser', description: `${tools.length} free tools for pictures, PDFs, text, data and code. Nothing to install and nothing uploaded.`,
    body: `<section class="hero">
  <div class="hero-grid">
  <div class="hero-copy">
    <h1><span>Small</span> <span>jobs,</span><br><span>simply</span> <span>sorted.</span></h1>
    <p>${tools.length} tools for pictures, PDFs, writing, numbers and code. They run inside your browser, so what you open stays with you.</p>
    <div class="row">
      <button class="button button-solid" type="button" data-search>${icon('search')}Find a tool</button>
      <a class="button" href="/tools/">Browse all</a>
    </div>
  </div>
  <div class="tray">
  ${tabs()}
  <div class="dropbox" data-universal aria-label="Drop any file">
    <i>${icon('upload')}</i>
    <h2>Drop a file here</h2>
    <p class="hint">See which tools can work with it.</p>
    <div class="row">
      <button class="button button-solid" type="button" data-choose>Choose files</button>
      <button class="button" type="button" data-paste>Paste <kbd data-mod>Ctrl V</kbd></button>
    </div>
    <input type="file" multiple hidden>
  </div>
  </div>
  </div>
${ribbon()}
</section>
<section class="section" data-home-favorites hidden></section>
<section class="section">
  <header class="section-head"><h2>Browse by kind</h2></header>
  <ul class="kinds">${liveCategories.map(c => `<li data-hue="${c.hue}"><a href="/${c.id}/"><span class="kind-head"><i class="swatch">${icon(c.icon)}</i><h3>${c.name}</h3><b>${toolsIn(c.id).length}</b></span><p>${c.blurb}</p></a></li>`).join('')}</ul>
</section>
<section class="section">
  <header class="section-head"><h2>Good places to start</h2></header>
  ${grid(starters, ' starters')}
</section>`,
  });
}

const filterBox = label => `<input class="input filter" type="search" placeholder="${label}" aria-label="${label}" data-filter autocomplete="off">
<p class="notice" data-filter-empty hidden>No tool here matches that. Try the search at the top.</p>`;

export function allTools() {
  return page({ path: '/tools/', title: 'All tools | Simply Sorted', description: 'Every Simply Sorted tool in one list.',
    body: `<header class="page-head" data-hue="leaf"><h1>All tools</h1><p>${tools.length} tools. All of them run on your device.</p>${filterBox('Filter this list')}</header>
${liveCategories.map(c => `<section class="section" data-group><header class="section-head" data-hue="${c.hue}"><i class="swatch">${icon(c.icon)}</i><h2><a href="/${c.id}/">${c.name}</a></h2></header>${grid(toolsIn(c.id))}</section>`).join('\n')}` });
}

export function categoryPage(c) {
  return page({ path: `/${c.id}/`, title: `${c.name} tools | Simply Sorted`, description: c.blurb,
    body: `${chips(c.id)}
<header class="page-head" data-hue="${c.hue}"><div class="title-row"><i class="swatch swatch-big">${icon(c.icon)}</i><h1>${c.name}</h1></div><p>${c.blurb} ${toolsIn(c.id).length} tools.</p>${filterBox(`Filter ${c.name.toLowerCase()} tools`)}</header>
<div data-group>${grid(toolsIn(c.id))}</div>` });
}

export function toolPage(t) {
  const c = category(t.cat);
  const list = toolsIn(t.cat);
  const at = list.indexOf(t);
  // The neighbours in the list are usually the closest relatives.
  const related = [...list.slice(at + 1), ...list.slice(0, at)].slice(0, 6);
  return page({
    path: `/tools/${t.id}/`, title: `${t.name} | Simply Sorted`, description: `${t.desc} Runs in your browser, nothing is uploaded.`,
    scripts: [`/assets/js/tools/${t.engine || 'run'}.js`],
    body: `<header class="tool-head" data-hue="${c.hue}">
  <i class="swatch swatch-big">${icon(t.icon)}</i>
  <div><p class="crumb"><a href="/${c.id}/">${c.name}</a></p><h1>${esc(t.name)}</h1><p>${esc(t.desc)}</p></div>
  <button class="icon-button" type="button" data-favorite="${t.id}" aria-pressed="false" aria-label="Keep in favorites">${icon('star')}</button>
</header>
<div class="tool" data-hue="${c.hue}" data-tool="${t.id}"${t.engine ? ` data-engine="${t.engine}" data-mode="${t.mode}"` : ` data-kit="${t.kit}"`}${t.accept === null ? '' : ` data-accept="${esc(t.accept)}"`}></div>
<noscript><p class="notice">This tool needs JavaScript to run in your browser.</p></noscript>
<p class="hint report">Something not working in ${esc(t.name)}? <a href="${mail(`Simply Sorted: ${t.name}`, REPORT(t.name))}">Email me about it</a>.</p>
${related.length ? `<section class="section"><header class="section-head"><h2>Nearby tools</h2></header>${grid(related)}</section>` : ''}`,
  });
}

export function libraryPage(kind) {
  const recent = kind === 'recent';
  return page({ path: `/${kind}/`, noindex: true, title: `${recent ? 'Recent' : 'Favorites'} | Simply Sorted`, description: 'Stored only in this browser.',
    body: `<header class="page-head" data-hue="${recent ? 'lake' : 'ochre'}"><h1>${recent ? 'Recent' : 'Favorites'}</h1><p>${recent ? 'Tools you used and names of files you opened. Kept only in this browser.' : 'Tools you starred. Kept only in this browser.'}</p></header>
<div data-library="${kind}"></div>` });
}

export function settingsPage() {
  return page({ path: '/settings/', noindex: true, title: 'Settings | Simply Sorted', description: 'Your settings, stored only in this browser.',
    body: `<header class="page-head" data-hue="slate"><h1>Settings</h1><p>Everything here is saved in this browser only.</p></header>
<section class="panel" data-hue="iris"><h2>Theme</h2><div class="segmented" data-setting="theme" role="group" aria-label="Theme">
  <button type="button" data-value="light">Light</button><button type="button" data-value="dark">Dark</button><button type="button" data-value="system">System</button></div></section>
<section class="panel" data-hue="lake"><h2>Recent file names</h2><p>Remember the names and sizes of files you open. The files themselves are never kept.</p>
  <div class="segmented" data-setting="recentFiles" role="group" aria-label="Recent file names"><button type="button" data-value="on">On</button><button type="button" data-value="off">Off</button></div></section>
<section class="panel" data-hue="brick"><h2>Erase saved data</h2><p>Removes favorites, recent items and settings from this browser.</p><button class="button" type="button" data-erase>Erase everything</button><p class="status" role="status" data-erase-status></p></section>` });
}

export function privacyPage() {
  return page({ path: '/privacy/', title: 'Privacy | Simply Sorted', description: 'Files stay on your device. No accounts and no analytics.',
    body: `<header class="page-head" data-hue="pine"><h1>Your files stay here</h1><p>The tools read your files and text inside this browser tab and make the results there too.</p></header>
<section class="panel" data-hue="lake"><h2>What leaves your device</h2><p>Nothing you type or open, apart from requests you send with the HTTP client. Otherwise the browser only downloads this website's own pages, scripts and fonts. A security rule sent with the pages tells the browser to refuse connections to other sites. The one exception is the <a href="/tools/http-client/">HTTP client</a>: it sends the request you write to the address you type.</p><p>The company that hosts the site can see ordinary visit details such as your IP address, as with any website.</p><p>The <em>Buy me a coffee</em> button in the footer is an ordinary link. Nothing is sent to that site until you click it, and it opens in a new tab on Buy Me a Coffee, which has its own privacy policy.</p><p>If you choose to <a href="/contact/">email me</a>, your address and what you write reach my Gmail inbox.</p></section>
<section class="panel" data-hue="ochre"><h2>What is saved</h2><p>In this browser only: your theme, starred tools, recently used tools, if left on, the names and sizes of files you opened, and the last draft of each business document with your details and logo. A file you drop on the home page is held briefly so the next tool can open it, then removed.</p><p><a href="/settings/">Erase it in Settings.</a></p></section>
<section class="panel" data-hue="brick"><h2>What we do not do</h2><p>No accounts, no analytics, no advertising.</p></section>` });
}

export function contactPage() {
  return page({ path: '/contact/', title: 'Contact | Simply Sorted', description: 'Report a problem or ask for a tool by email.',
    body: `<header class="page-head" data-hue="iris"><h1>Get in touch</h1><p>Something broken, confusing or missing? Email me.</p>
  <div class="row"><a class="button button-solid" href="${mail('Simply Sorted')}">Send an email</a><button class="button" type="button" data-copy-address="${EMAIL}" hidden>Copy address</button></div>
  <p class="address">${EMAIL}</p></header>
<section class="panel" data-hue="brick"><h2>Report a problem</h2><p>Say which tool, what you did and what happened. Please do not attach private files; describe them, or send a harmless sample.</p><p><a class="button" href="${mail('Simply Sorted: problem report', REPORT(''))}">Write a report</a></p></section>
<section class="panel" data-hue="ochre"><h2>Ask for a tool</h2><p>Tell me what you wanted to do and what you would put in.</p><p><a class="button" href="${mail('Simply Sorted: tool request')}">Ask for a tool</a></p></section>
<section class="panel" data-hue="pine"><h2>Use GitHub instead</h2><p>If you have a GitHub account, you can file the report where everyone can follow it.</p><p><a class="button" href="${REPO}/issues/new/choose">Open an issue</a></p></section>` });
}

export function notFound() {
  return page({ path: '/404', noindex: true, title: 'Page not found | Simply Sorted', description: 'Page not found.',
    body: `<header class="page-head" data-hue="rose"><h1>Nothing here</h1><p><a href="/">Go to the home page</a> or <a href="/tools/">see all tools</a>.</p><p>Looking for a tool that is not here? <a href="${mail('Simply Sorted: tool request')}">Ask for it by email</a>.</p></header>` });
}
