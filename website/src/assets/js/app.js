// Behaviour shared by every page: theme, search, favorites, recent, settings and the drop box.
import { favorites, recent, handoff, eraseEverything } from './store.js';
import { CATEGORIES, categoryOf, extension } from './types.js';
import { el, size, toolList, chooseFiles, accepts } from './ui.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
if ('mac' in document.documentElement.dataset) $$('[data-mod]').forEach(k => { k.textContent = k.textContent.replace('Ctrl ', '⌘ '); });

/* theme */
const setTheme = value => {
  try { localStorage.setItem('ss.theme', value); } catch {}
  const dark = value === 'dark' || (value === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
};
$('[data-theme-toggle]')?.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

/* the moving list on the home page */
$('[data-ribbon]')?.addEventListener('click', e => {
  const button = e.currentTarget, paused = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(paused));
  button.closest('.ribbon').toggleAttribute('data-paused', paused);
});

/* the contact page */
const copyAddress = $('[data-copy-address]');
if (copyAddress && navigator.clipboard) {
  copyAddress.hidden = false;
  copyAddress.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copyAddress.dataset.copyAddress); copyAddress.textContent = 'Copied'; }
    catch { copyAddress.textContent = 'Select the address below'; }
  });
}

/* search */
let palette;
async function openSearch() {
  if (!palette) {
    const input = el('input', { type: 'search', placeholder: 'Search tools', 'aria-label': 'Search tools', autocomplete: 'off' });
    const list = el('ul');
    palette = el('dialog', { class: 'palette', 'aria-label': 'Search tools' }, input, list);
    document.body.append(palette);
    const [tools, art] = await Promise.all([toolList(), icons()]);
    let selected = 0;
    const draw = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      const fav = favorites.list();
      const query = words.join(' ');
      const hits = tools.map(t => {
        const name = t.name.toLowerCase(), all = `${name} ${t.id.replace(/-/g, ' ')} ${t.catName} ${t.desc} ${t.keywords}`.toLowerCase();
        if (!words.every(w => all.includes(w))) return null;
        const exact = name === query ? 40 : query && name.startsWith(query) ? 12 : 0;
        return { t, score: exact + words.filter(w => name.includes(w)).length * 4 + (fav.includes(t.id) ? 3 : 0) - name.length / 100 };
      }).filter(Boolean);
      if (words.length || fav.length) hits.sort((a, b) => b.score - a.score);
      hits.splice(40);
      selected = 0;
      list.replaceChildren(...(hits.length ? hits.map(({ t }, i) => el('li', {},
        el('a', { href: `/tools/${t.id}/`, 'data-hue': t.hue, 'aria-selected': String(i === 0) }, swatch(art[t.icon]), el('span', {}, t.name, el('small', {}, t.desc))))) : [el('li', { class: 'hint' }, 'No tool matches that yet.')]));
    };
    input.addEventListener('input', draw);
    palette.addEventListener('keydown', e => {
      const links = $$('a', list);
      if (!links.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'Enter') return links[selected].click();
      selected = (selected + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length;
      links.forEach((a, i) => a.setAttribute('aria-selected', String(i === selected)));
      links[selected].scrollIntoView({ block: 'nearest' });
    });
    palette.addEventListener('click', e => { if (e.target === palette) palette.close(); });
    palette.draw = draw; palette.input = input;
  }
  if (palette.open) return palette.close();
  palette.input.value = ''; palette.draw(); palette.showModal(); palette.input.focus();
}
$$('[data-search]').forEach(b => b.addEventListener('click', openSearch));

/* keyboard */
const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
document.addEventListener('keydown', e => {
  if (e.key === '/' && !typing(e) && !palette?.open) { e.preventDefault(); return openSearch(); }
  if (!(e.metaKey || e.ctrlKey)) return;
  const key = e.key.toLowerCase();
  if (key === 'k') { e.preventDefault(); openSearch(); }
  if (key === 'o') { const input = $('input[type=file]'); if (input) { e.preventDefault(); input.click(); } }
});

/* favorites */
$$('[data-favorite]').forEach(b => {
  const paint = () => b.setAttribute('aria-pressed', String(favorites.has(b.dataset.favorite)));
  paint();
  b.addEventListener('click', () => { favorites.toggle(b.dataset.favorite); paint(); });
});

const current = $('.tool[data-tool]');
if (current) recent.tool(current.dataset.tool);

/* cards drawn in the browser (favorites, recent, home) */
let iconsPromise;
const icons = () => iconsPromise ||= fetch('/assets/icons.json').then(r => r.json());
const swatch = svg => { const i = el('i', { class: 'swatch' }); i.innerHTML = svg || ''; return i; };
async function cards(ids) {
  const [tools, art] = await Promise.all([toolList(), icons()]);
  return el('ul', { class: 'grid' }, ...ids.map(id => tools.find(t => t.id === id)).filter(Boolean).map(t => el('li', { class: 'card', 'data-hue': t.hue, 'data-tool': t.id },
    el('a', { href: `/tools/${t.id}/` }, swatch(art[t.icon]), el('span', { class: 'card-name' }, t.name), el('span', { class: 'card-desc' }, t.desc)))));
}

const homeFavorites = $('[data-home-favorites]');
if (homeFavorites && favorites.list().length) cards(favorites.list().slice(0, 8)).then(list => {
  homeFavorites.replaceChildren(el('header', { class: 'section-head' }, el('h2', {}, 'Your favorites'), el('a', { class: 'hint', href: '/favorites/' }, 'All of them')), list);
  homeFavorites.hidden = false;
});

const library = $('[data-library]');
if (library) (async () => {
  const tools = await toolList();
  const byId = id => tools.find(t => t.id === id);
  const draw = async () => {
    if (library.dataset.library === 'favorites') {
      const ids = favorites.list();
      library.replaceChildren(ids.length ? await cards(ids) : el('p', { class: 'notice' }, 'Nothing starred yet. Open a tool and press the star. ', el('a', { href: '/tools/' }, 'See all tools')));
      return;
    }
    const used = recent.tools(), files = recent.files();
    if (!used.length && !files.length) return library.replaceChildren(el('p', { class: 'notice' }, 'Nothing here yet.'));
    library.replaceChildren(el('div', { class: 'section' }, ...[
      files.length ? el('section', { class: 'box' }, el('h2', {}, 'Files'), el('ul', { class: 'files' }, ...files.map(f => el('li', { class: 'file' }, el('span', { class: 'file-text' }, el('span', { class: 'file-name' }, f.name), el('span', { class: 'file-note' }, `${size(f.size)}, ${new Date(f.at).toLocaleString()}`)), byId(f.tool) ? el('a', { class: 'button button-small', href: `/tools/${f.tool}/` }, byId(f.tool).name) : null)))) : null,
      used.length ? el('h2', {}, 'Tools you used') : null,
      used.length ? await cards(used.map(u => u.id)) : null,
      el('div', { class: 'row' }, el('button', { class: 'button', type: 'button', onclick: () => { recent.clear(); draw(); } }, 'Clear this list')),
    ].filter(Boolean)));
  };
  draw();
})();

/* filtering a long list on the page */
const filter = $('[data-filter]');
if (filter) filter.addEventListener('input', () => {
  const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
  let any = false;
  for (const group of $$('[data-group]')) {
    let here = false;
    for (const item of $$('.card', group)) {
      const hit = words.every(w => item.textContent.toLowerCase().includes(w));
      item.hidden = !hit; here ||= hit;
    }
    group.hidden = !here; any ||= here;
  }
  $('[data-filter-empty]').hidden = any;
});

/* settings */
$$('[data-setting]').forEach(group => {
  const key = group.dataset.setting;
  const value = () => key === 'theme' ? (localStorage.getItem('ss.theme') || 'system') : (recent.filesOn() ? 'on' : 'off');
  const paint = () => $$('button', group).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value())));
  group.addEventListener('click', e => { const v = e.target.dataset.value; if (!v) return; key === 'theme' ? setTheme(v) : recent.setFiles(v); paint(); });
  paint();
});
$('[data-erase]')?.addEventListener('click', async () => {
  if (!confirm('Erase favorites, recent items and settings from this browser?')) return;
  await eraseEverything();
  $('[data-erase-status]').textContent = 'Erased.';
  setTheme('system');
  $$('[data-setting] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === 'system' || b.dataset.value === 'on')));
});

/* the drop box on the home page */
const box = $('[data-universal]');
if (box) {
  // The tools most people want for each kind of file. Only those that accept the file are shown.
  const LIKELY = {
    image: 'image-compress image-convert image-resize image-crop remove-background images-to-pdf',
    images: 'images-to-pdf batch-compress batch-resize batch-convert image-combine zip-create',
    pdf: 'pdf-compress pdf-merge pdf-split pdf-to-jpg pdf-sign pdf-editor',
    pdfs: 'pdf-merge pdf-compare pdf-interleave zip-create',
    video: 'video-trim video-compress video-converter video-to-gif extract-audio video-resize',
    audio: 'audio-trimmer audio-converter audio-volume audio-joiner audio-speed audio-fade',
    audios: 'audio-joiner audio-converter zip-create',
    csv: 'csv-studio csv-cleaner csv-chart csv-to-json csv-sort-filter csv-analyzer',
    json: 'json-formatter json-viewer json-validator json-to-csv json-studio json-minifier',
    text: 'word-counter text-to-pdf find-replace text-cleaner case-converter text-analyzer',
    md: 'markdown-preview markdown-to-pdf markdown-to-html markdown-editor word-counter',
    zip: 'zip-browser zip-tool file-hash encrypt-file',
    docx: 'docx-to-pdf zip-create file-inspector file-hash encrypt-file',
    pptx: 'pptx-to-pdf zip-create file-inspector file-hash encrypt-file',
    other: 'zip-create file-inspector file-hash encrypt-file file-type-detector hex-viewer',
  };
  const likely = files => {
    const one = f => {
      const e = extension(f.name);
      const named = group => CATEGORIES[group].split(' ').includes(e);
      if (f.type.startsWith('image/') || (!f.type && named('Images'))) return 'image';
      if (f.type.startsWith('video/') || (!f.type && named('Videos'))) return 'video';
      if (f.type.startsWith('audio/') || (!f.type && named('Audio'))) return 'audio';
      return { pdf: 'pdf', csv: 'csv', tsv: 'csv', json: 'json', txt: 'text', md: 'md', zip: 'zip', docx: 'docx', pptx: 'pptx' }[e] || 'other';
    };
    const kinds = new Set(files.map(one)), kind = kinds.size === 1 ? [...kinds][0] : 'other';
    return LIKELY[files.length > 1 && LIKELY[`${kind}s`] ? `${kind}s` : kind].split(' ');
  };

  const heading = $('h2', box), note = $('.hint', box), choose = $('[data-choose]', box);
  let held = [], sheet, thumb;
  const again = el('button', { class: 'button button-solid', type: 'button', 'data-again': true, hidden: true, onclick: () => show(held) }, 'Show tools');
  choose.before(again);

  function build() {
    sheet = el('dialog', { class: 'pick', 'data-detected': true, 'aria-labelledby': 'pick-title' });
    sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', () => { if (thumb) URL.revokeObjectURL(thumb); thumb = null; });
    chooseFiles(sheet, show);
    document.body.append(sheet);
  }

  async function show(files) {
    files = [...files];
    if (!files.length) return;
    const [tools, art] = await Promise.all([toolList(), icons()]);
    const single = files.length === 1;
    const kind = single ? await categoryOf(files[0]) : `${files.length} files`;
    // Tools made for this kind of file come first, general ones after.
    const fits = tools.filter(t => t.accept !== null && files.every(f => accepts(t.accept, f))).sort((a, b) => (a.accept === '') - (b.accept === ''));
    const wanted = likely(files).map(id => fits.find(t => t.id === id)).filter(Boolean);
    const top = [...new Set([...wanted, ...fits])].slice(0, 6), rest = fits.filter(t => !top.includes(t));
    const special = fits.some(t => t.accept !== '');

    held = files;
    heading.textContent = single ? 'Your file is ready' : 'Your files are ready';
    note.textContent = single ? files[0].name : `${files.length} files`;
    again.hidden = false;
    choose.classList.remove('button-solid');

    const open = async t => { try { await handoff.put(t.id, files); } catch {} sheet.close(); location.href = `/tools/${t.id}/`; };
    const item = (t, big) => el('li', { 'data-words': `${t.name} ${t.desc} ${t.keywords}`.toLowerCase() },
      el('button', { class: big ? 'pick-card' : 'button button-small', type: 'button', 'data-hue': t.hue, 'data-open': t.id, onclick: () => open(t) },
        ...(big ? [swatch(art[t.icon]), el('span', {}, t.name, el('small', {}, t.desc))] : [t.name])));

    if (!sheet) build();
    if (thumb) URL.revokeObjectURL(thumb);
    thumb = single && files[0].type.startsWith('image/') ? URL.createObjectURL(files[0]) : null;
    const mark = swatch(art[top[0]?.icon]);
    const picture = thumb ? el('img', { class: 'pick-thumb', src: thumb, alt: '', onerror: e => e.target.replaceWith(mark) }) : mark;

    const search = el('input', { class: 'input', type: 'search', placeholder: `Search ${fits.length} tools for ${single ? 'this file' : 'these files'}`, 'aria-label': 'Search these tools', autocomplete: 'off' });
    const first = el('ul', { class: 'pick-top' }, ...top.map(t => item(t, true)));
    const more = rest.length ? el('details', { class: 'pick-more' }, el('summary', {}, `Show ${rest.length} more tools`), el('ul', {}, ...rest.map(t => item(t, false)))) : null;
    const none = el('p', { class: 'hint', role: 'status', hidden: true }, 'No tool here matches that word.');
    search.addEventListener('input', () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let any = false;
      for (const li of $$('li', sheet)) { li.hidden = !words.every(w => li.dataset.words.includes(w)); any ||= !li.hidden; }
      if (more) more.open = words.length > 0;
      none.hidden = any;
    });
    search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $$('li', sheet).find(li => !li.hidden)?.firstChild.click(); } });

    sheet.dataset.hue = special ? top[0].hue : 'pine';
    sheet.replaceChildren(
      el('header', { class: 'pick-head' }, picture,
        el('div', {}, el('h2', { id: 'pick-title', tabindex: '-1', autofocus: true }, 'What shall we do with it?'),
          el('p', {}, single ? `${files[0].name} (${kind}, ${size(files[0].size)})` : `${files.length} files: ${files.slice(0, 3).map(f => f.name).join(', ')}${files.length > 3 ? ' and more' : ''}`)),
        el('button', { class: 'button button-small', type: 'button', onclick: () => sheet.close() }, 'Close')),
      el('div', { class: 'pick-body' },
        el('p', {}, special ? `Choose a tool and ${single ? 'your file opens' : 'your files open'} in it.` : `No tool is made just for ${single ? 'this kind of file' : 'this mix of files'}. These work with any file.`),
        search, first, more, none));
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }

  const input = $('input[type=file]', box);
  input.addEventListener('change', () => { show(input.files); input.value = ''; });
  choose.addEventListener('click', () => input.click());
  $('[data-paste]', box).addEventListener('click', async () => {
    try {
      const items = await navigator.clipboard.read();
      const files = [];
      for (const item of items) for (const type of item.types) if (type.startsWith('image/')) files.push(new File([await item.getType(type)], `pasted.${type.split('/')[1]}`, { type }));
      if (files.length) show(files); else alert('The clipboard holds no picture. Copy one, or drop a file instead.');
    } catch { alert('This browser would not share the clipboard. Press Ctrl V or Command V instead.'); }
  });
  chooseFiles(box, show);
  document.addEventListener('paste', e => { if (e.clipboardData.files.length && (!typing(e) || sheet?.open)) show(e.clipboardData.files); });
}

export { extension };
