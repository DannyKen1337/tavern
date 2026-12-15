import test from 'node:test';
import assert from 'node:assert/strict';
import { facebookPostUrl } from './socialLink.js';

test('a sima poszt linkje a bolt oldal-azonosítójával készül', () => {
  assert.equal(
    facebookPostUrl('902244629644470_122148540801171704', 'https://www.facebook.com/122146868331171704/posts/122148540801171704'),
    'https://www.facebook.com/permalink.php?story_fbid=122148540801171704&id=902244629644470',
  );
  assert.equal(facebookPostUrl('1209022745638820_122138863599474905', undefined), 'https://www.facebook.com/permalink.php?story_fbid=122138863599474905&id=1209022745638820');
});

test('a reel / videó linkje marad', () => {
  assert.equal(facebookPostUrl('902244629644470_1', 'https://www.facebook.com/reel/1075110985616443/'), 'https://www.facebook.com/reel/1075110985616443/');
});

test('ismeretlen azonosítónál a Facebook linkje marad', () => {
  assert.equal(facebookPostUrl('oldal-deb_1001', 'https://www.facebook.com/taverndebrecen/posts/1'), 'https://www.facebook.com/taverndebrecen/posts/1');
  assert.equal(facebookPostUrl('', null), null);
});
