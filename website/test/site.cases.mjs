import * as L from '../src/layout.mjs';
import { rank } from '../src/assets/js/search.js';
import { categories } from '../src/registry.mjs';

export default async function ({ test, assert, tools }) {
  await test('site: the home page and the questions page only link to tools that exist', () => {
    const home = L.home(), faq = L.faqPage();
    for (const [, id] of (home + faq).matchAll(/href="\/tools\/([a-z0-9-]+)\//g)) assert.ok(tools.some(t => t.id === id), `no tool called ${id}`);
    const banner = home.split('<div class="promise"')[1].split('</section>')[0];
    assert.equal(banner.split('<li>').length - 1, 4, 'privacy points');
    assert.ok(!banner.includes('/tools/'), 'the banner repeats no tools');
    assert.ok(home.split('<details ').length > 1 && faq.split('<details ').length > home.split('<details ').length, 'questions missing');
    assert.equal((faq.match(/<details name="faq" /g) || []).length, faq.split('<details ').length - 1, 'every question shares one group, so only one is open');
    assert.ok(!/>undefined<|\bNaN\b/.test(home + faq), 'odd value');
  });
  await test('site: search understands everyday words', () => {
    const list = tools.map(t => ({ ...t, catName: categories.find(c => c.id === t.cat).name }));
    const first = q => rank(list, q)[0]?.id;
    for (const [q, id] of [['compress photo', 'image-compress'], ['shrink photo', 'image-compress'], ['shrink pdf', 'pdf-compress'], ['bg remover', 'remove-background'], ['join pdf', 'pdf-merge'], ['cut video', 'video-trim']]) assert.equal(first(q), id, q);
    assert.equal(rank(list, 'constructor zzz').length, 0);
  });
}
