import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPrefs, defaultPrefs, topicOfUrl, mailAudience, GAMES, STORE_IDS, TOPIC_IDS } from './playerPrefs.js';

test('a beállítás tisztítása: ismeretlen érték kimarad, e-mail és push csak kifejezett igennel', () => {
  assert.deepEqual(cleanPrefs({ stores: ['miskolc', 'x', 'miskolc'], games: ['Pokémon TCG', 'nincs'], topics: ['hir', 'spam'], email: 'true', push: 1 }),
    { stores: ['miskolc'], games: ['Pokémon TCG'], topics: ['hir'], email: false, push: false });
  assert.deepEqual(cleanPrefs({ stores: [], games: GAMES, topics: [], email: true, push: true }), { stores: STORE_IDS, games: [], topics: [], email: true, push: true });
  assert.deepEqual(cleanPrefs(), { stores: STORE_IDS, games: [], topics: [], email: false, push: false });
});

test('az új fiók alapja: minden érdekli, de értesítést nem kér (a hozzájárulás nem lehet előre bepipálva)', () => {
  assert.deepEqual(defaultPrefs(), { stores: STORE_IDS, games: [], topics: TOPIC_IDS, email: false, push: false });
});

test('az értesítés témája a linkből', () => {
  assert.equal(topicOfUrl('/esemeny/abc'), 'esemeny');
  assert.equal(topicOfUrl('/naptar'), 'esemeny');
  assert.equal(topicOfUrl('/liga'), 'esemeny');
  assert.equal(topicOfUrl('/elorendeles?termek=1'), 'elorendeles');
  assert.equal(topicOfUrl('/'), 'hir');
  assert.equal(topicOfUrl('/galeria'), 'hir');
  assert.equal(topicOfUrl('/esemenyek-mas'), 'hir');
});

test('e-mail címzettek: kérte, van címe, és illik rá a bolt, a játék, a téma', () => {
  assert.deepEqual(mailAudience({ stores: ['debrecen'], topic: 'hir' }), { 'prefs.email': true, email: { $type: 'string' }, 'prefs.stores': { $in: ['debrecen'] }, 'prefs.topics': 'hir' });
  assert.deepEqual(mailAudience({ stores: ['debrecen'], game: 'Riftbound', topic: 'esemeny' }).$or, [{ 'prefs.games': { $size: 0 } }, { 'prefs.games': 'Riftbound' }]);
});
