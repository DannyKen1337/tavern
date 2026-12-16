// Nevezési díj (futtatás: npm run test:unit)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryFee, feeAllowed, feeLabel } from './entryFee.js';

test('a megadott díj forintban, egész számként', () => {
  assert.equal(entryFee({ category: 'Magic: The Gathering', price: 2000 }), 2000);
  assert.equal(entryFee({ category: 'Magic: The Gathering' }), null);
  assert.equal(entryFee({ category: 'Magic: The Gathering', price: null }), null);
  assert.equal(entryFee({ category: 'Magic: The Gathering', price: 0 }), null);
  assert.equal(entryFee({ category: 'Magic: The Gathering', price: 12.5 }), null);
});

test('Riftboundnál és közösségi eseménynél nincs díj', () => {
  assert.equal(entryFee({ category: 'Riftbound', price: 2000 }), null);
  assert.equal(feeAllowed({ category: 'Riftbound' }), false);
  assert.equal(entryFee({ category: 'Lorcana', eventType: 'community', price: 2000 }), null);
});

test('a prerelease-nél „Ár”, máshol „Nevezési díj”', () => {
  assert.equal(feeLabel({ category: 'Pokémon TCG', eventType: 'prerelease' }), 'Ár');
  assert.equal(feeLabel({ category: 'Pokémon TCG', eventType: 'tournament' }), 'Nevezési díj');
});
