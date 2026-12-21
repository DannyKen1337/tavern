import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeQuickEdit, quickEditProblem, canQuickEditStores, quickEditLog } from './quickEdit.js';

test('csak a három mező mehet át', () => {
  assert.deepEqual(sanitizeQuickEdit({ stock: '12', isOpen: false }), { fields: { stock: 12, isOpen: false } });
  assert.deepEqual(sanitizeQuickEdit({ stock: '' }), { fields: { stock: null } });
  assert.equal(sanitizeQuickEdit({ stock: 3, price: 1 }).status, 400);
  assert.equal(sanitizeQuickEdit({ name: 'x' }).status, 400);
  assert.equal(sanitizeQuickEdit({}).status, 400);
  assert.ok(sanitizeQuickEdit(null).error);
  assert.ok(sanitizeQuickEdit([1]).error);
});

test('rossz értékek', () => {
  for (const stock of [-1, 1.5, 'abc', 100001, true]) assert.equal(sanitizeQuickEdit({ stock }).field, 'stock');
  assert.equal(sanitizeQuickEdit({ isOpen: 'true' }).field, 'isOpen');
  assert.equal(sanitizeQuickEdit({ shopEnabled: 1 }).field, 'shopEnabled');
});

test('ár nélkül nincs online fizetés, a foglalt darab alá nem mehet a készlet', () => {
  assert.equal(quickEditProblem({ price: null }, { shopEnabled: true }).field, 'shopEnabled');
  assert.equal(quickEditProblem({ price: 1990 }, { shopEnabled: true }), null);
  assert.equal(quickEditProblem({ price: 1990 }, { stock: 2 }, { held: 3 }).field, 'stock');
  assert.equal(quickEditProblem({ price: 1990 }, { stock: 3 }, { held: 3 }), null);
  assert.equal(quickEditProblem({ price: 1990 }, { stock: null }, { held: 3 }), null);
});

test('boltszűrés: csak a saját boltjában árult terméket szerkesztheti', () => {
  const miskolc = { role: 'admin', allowedStores: ['miskolc'] };
  assert.equal(canQuickEditStores(miskolc, { stores: ['debrecen'] }), false);
  assert.equal(canQuickEditStores(miskolc, { stores: ['debrecen', 'miskolc'] }), true);
  assert.equal(canQuickEditStores(miskolc, { stores: [] }), true);
  assert.equal(canQuickEditStores({ role: 'admin' }, { stores: ['debrecen'] }), true);
  assert.equal(canQuickEditStores({ role: 'owner', allowedStores: [] }, { stores: ['debrecen'] }), true);
  assert.equal(canQuickEditStores({ role: 'viewer' }, { stores: [] }), false);
  assert.equal(canQuickEditStores(null, {}), false);
});

test('napló szöveg', () => {
  assert.equal(quickEditLog({ name: 'ETB', stock: 5, isOpen: true }, { stock: null, isOpen: false }), 'ETB: készlet: 5 → korlátlan, látszik: be → ki');
});
