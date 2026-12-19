import test from 'node:test';
import assert from 'node:assert/strict';
import { demoFacebookPosts } from './socialDemo.js';
import { tidyPost } from './postText.js';

test('bemutató posztok mindhárom boltból, a legújabb elöl', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const posts = demoFacebookPosts(now);
  assert.ok(posts.length >= 5);
  assert.deepEqual(new Set(posts.map(p => p.store)), new Set(['debrecen', 'jatekceh', 'miskolc']));
  assert.equal(new Set(posts.map(p => p.id)).size, posts.length);
  for (const p of posts) {
    assert.equal(p.source, 'facebook');
    assert.ok(Date.parse(p.date) < now);
    assert.ok(p.url.startsWith('https://www.facebook.com/'));
    assert.equal(p.image, p.images[0] || null);
    for (const src of p.images) assert.match(src, /^\/weblapteszt\/photos\/[\w-]+\.webp$/);
  }
  assert.deepEqual(posts.map(p => p.date), [...posts.map(p => p.date)].sort().reverse());
});

test('van köztük hosszú, hashtages, több képes és kép nélküli poszt is', () => {
  const posts = demoFacebookPosts();
  assert.ok(posts.some(p => tidyPost(p.text).long && tidyPost(p.text).tags.length));
  assert.ok(posts.some(p => !tidyPost(p.text).long));
  assert.ok(posts.some(p => p.images.length > 1));
  assert.ok(posts.some(p => p.images.length === 0));
});
