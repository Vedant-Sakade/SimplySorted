import * as L from '../src/layout.mjs';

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
}
