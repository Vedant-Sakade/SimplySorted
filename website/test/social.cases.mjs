import { xLength, splitThread, hashtags, keepBreaks, cover, contain } from '../src/assets/js/kits/social.js';

export default async ({ test, call, assert }) => {
  await test('social-character-counter: how X counts', () => { assert.equal(xLength('abc'), 3); assert.equal(xLength('see https://example.com/a/very/long/address'), 27); assert.equal(xLength('漢字'), 4); assert.equal(xLength('👩‍👩‍👧'), 2); assert.equal(xLength('’'), 1); });
  await test('thread-splitter: nothing lost and nothing too long', () => {
    const text = `${'This is a sentence that goes on for a while. '.repeat(30)}\n\n${'x'.repeat(700)} end.`;
    const parts = splitThread(text, 280);
    assert.ok(parts.every(p => xLength(p) <= 280), 'too long');
    const bare = s => s.replace(/\s+/g, '');
    assert.equal(bare(parts.map(p => p.replace(/ \d+\/\d+$/, '')).join('')), bare(text));
    assert.deepEqual(splitThread('Short.', 280), ['Short.']);
  });
  await test('hashtag-formatter: clean and unique', () => { assert.deepEqual(hashtags('slow living, Hand made\n#slowliving, 2024').tags, ['#SlowLiving', '#HandMade']); assert.equal(hashtags('a,b,c', { limit: 2 }).dropped, 1); });
  await test('line-break-formatter: round trip', async () => { const kept = keepBreaks('a\n\nb'); assert.equal(kept, 'a\n⠀\nb'); assert.equal((await call('line-break-formatter', { text: kept, way: 'remove' })).text, 'a\n\nb'); });
  await test('caption-formatter: tags to the end', async () => assert.equal((await call('caption-formatter', { text: 'Hi #a there  \n\n\n\n#B #a', move: true, keep: false })).text, 'Hi there\n\n#a #B'));
  await test('social-image-resizer: cropping keeps shape', () => { assert.deepEqual(cover(200, 100, 100, 100), [50, 0, 100, 100]); assert.deepEqual(contain(200, 100, 100, 100), [0, 25, 100, 50]); });
};
