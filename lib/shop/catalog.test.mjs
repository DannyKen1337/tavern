import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicShopProduct, maxForCart, availability, filterProducts, SHOP_FILTER } from './catalogView.js';
import { cleanCart } from './cart.js';

const ID = (n) => String(n).padStart(24, 'a');

test('nyilvános termék: csak a megjeleníthető mezők, szabad készlet a foglalásokkal', () => {
  const p = publicShopProduct({ _id: ID(1), name: 'Booster', price: 1990, stock: 10, reservedStock: 3, perPersonLimit: 2, kind: 'stock', images: ['https://x/a.webp', 5], stores: ['debrecen'], buyers: [{ email: 'titok@x.hu' }], shopEnabled: true }, 2);
  assert.deepEqual(Object.keys(p).sort(), ['category', 'description', 'free', 'id', 'images', 'kind', 'name', 'perPersonLimit', 'price', 'releaseDate', 'stores'].sort());
  assert.equal(p.free, 5);
  assert.deepEqual(p.images, ['https://x/a.webp']);
  assert.equal(publicShopProduct({ _id: ID(2), price: 1, stock: null }).free, null);
  assert.equal(publicShopProduct({ _id: ID(3), price: 1, stock: 2, reservedStock: 5 }).free, 0);
  assert.equal(publicShopProduct({ _id: ID(4), price: 1, kind: 'valami' }).kind, 'preorder');
  assert.deepEqual(SHOP_FILTER, { isOpen: true, shopEnabled: true, price: { $gt: 0 } });
});

test('kosár maximuma: a limit, a szabad készlet és a 10 db közül a legkisebb', () => {
  assert.equal(maxForCart({ perPersonLimit: 0, free: null }), 10);
  assert.equal(maxForCart({ perPersonLimit: 2, free: null }), 2);
  assert.equal(maxForCart({ perPersonLimit: 5, free: 3 }), 3);
  assert.equal(maxForCart({ perPersonLimit: 0, free: 0 }), 0);
});

test('elérhetőség: elfogyott, kevés maradt, készleten / előrendelhető', () => {
  assert.equal(availability({ free: 0 }).key, 'out');
  assert.equal(availability({ free: 3 }).label, 'Már csak 3 db');
  assert.equal(availability({ free: 4, kind: 'stock' }).label, 'Készleten');
  assert.equal(availability({ free: null, kind: 'preorder' }).label, 'Előrendelhető');
});

test('szűrés és rendezés', () => {
  const list = [
    { id: 'a', category: 'Pokémon', stores: [], kind: 'stock', free: 2, price: 3000 },
    { id: 'b', category: 'Lorcana', stores: ['miskolc'], kind: 'preorder', free: null, price: 1000 },
    { id: 'c', category: 'Pokémon', stores: ['debrecen'], kind: 'stock', free: 0, price: 2000 },
  ];
  const ids = (o) => filterProducts(list, o).map(p => p.id);
  assert.deepEqual(ids({ game: 'Pokémon' }), ['a', 'c']);
  assert.deepEqual(ids({ store: 'debrecen' }), ['a', 'c']);
  assert.deepEqual(ids({ inStock: true }), ['a']);
  assert.deepEqual(ids({ preorder: true }), ['b']);
  assert.deepEqual(ids({ sort: 'price-asc' }), ['b', 'c', 'a']);
  assert.deepEqual(ids({ sort: 'price-desc' }), ['a', 'c', 'b']);
  assert.deepEqual(list.map(p => p.id), ['a', 'b', 'c']);
});

test('kosár tisztítása: csak érvényes azonosító és pozitív egész darab, összevonva, korláttal', () => {
  assert.deepEqual(cleanCart('nem tömb'), []);
  assert.deepEqual(cleanCart([
    { productId: ID(1).toUpperCase(), quantity: 2 },
    { productId: ID(1), quantity: 3, price: 1 },
    { productId: 'rossz', quantity: 1 },
    { productId: ID(2), quantity: 1.5 },
    { productId: ID(3), quantity: -1 },
    { productId: ID(4), quantity: 99 },
  ]), [{ productId: ID(1), quantity: 5 }, { productId: ID(4), quantity: 10 }]);
  assert.equal(cleanCart(Array.from({ length: 30 }, (_, i) => ({ productId: ID(i + 10), quantity: 1 }))).length, 20);
});
