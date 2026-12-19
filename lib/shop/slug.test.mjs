import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, gameSlug, gameHref, withSlugs, findBySlug } from './slug.js';

test('a termék nevéből ékezet nélküli, kötőjeles link lesz', () => {
  assert.equal(slugify('Pokémon Ascended Heroes – Elite Trainer Box'), 'pokemon-ascended-heroes-elite-trainer-box');
  assert.equal(slugify('Árvíztűrő tükörfúrógép!!'), 'arvizturo-tukorfurogep');
  assert.equal(slugify('Flesh & Blood: Uprising'), 'flesh-and-blood-uprising');
  assert.equal(slugify('   '), 'termek');
  assert.ok(slugify('x'.repeat(200)).length <= 80);
});

test('a játékoknak rövid, állandó linkje van', () => {
  assert.equal(gameSlug('Magic: The Gathering'), 'mtg');
  assert.equal(gameSlug('Pokémon TCG'), 'pokemon');
  assert.equal(gameSlug('Ismeretlen Játék'), 'ismeretlen-jatek');
  assert.equal(gameSlug(''), 'egyeb');
  assert.equal(gameHref('Disney Lorcana'), '/webshop/lorcana');
  assert.equal(gameHref(''), '/webshop');
});

test('azonos nevű termékeknél a régebbi kapja a tiszta linket, a többi az azonosító végét', () => {
  const list = withSlugs([
    { id: '65a000000000000000bbbbbb', name: 'Booster Box', category: 'Pokémon TCG' },
    { id: '65a000000000000000aaaaaa', name: 'Booster Box', category: 'Pokémon TCG' },
    { id: '65a000000000000000cccccc', name: 'Booster Box', category: 'Magic: The Gathering' },
  ]);
  assert.equal(list[1].href, '/webshop/pokemon/booster-box');
  assert.equal(list[0].href, '/webshop/pokemon/booster-box-bbbbbb');
  assert.equal(list[2].href, '/webshop/mtg/booster-box');
  assert.equal(findBySlug(list, 'pokemon', 'booster-box').id, list[1].id);
  assert.equal(findBySlug(list, 'POKEMON', 'Booster-Box-BBBBBB').id, list[0].id);
  assert.equal(findBySlug(list, 'mtg', 'booster-box').id, list[2].id);
  assert.equal(findBySlug(list, 'lorcana', 'booster-box'), null);
  assert.equal(findBySlug(list, 'pokemon', 'booster-box-dddddd'), null);
});
