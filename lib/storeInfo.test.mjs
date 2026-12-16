// A Google-jelölés dátumai (futtatás: npm run test:unit)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budapestIso, eventJsonLd } from './storeInfo.js';

test('magyar helyi idő télen +01:00, nyáron +02:00', () => {
  assert.equal(budapestIso('2026-11-11T17:30'), '2026-11-11T17:30:00+01:00');
  assert.equal(budapestIso('2026-07-01T18:00'), '2026-07-01T18:00:00+02:00');
});

test('hibás dátumra nincs jelölés', () => {
  assert.equal(budapestIso('2026-13-45T99:99'), null);
  assert.equal(eventJsonLd({ name: 'x', date: '2026-02-30T10:00' }, 'a'), null);
});

test('régi, időzónás (UTC) dátum: a pontos időpont magyar időben', () => {
  assert.equal(budapestIso('2025-01-01T17:00:00.000Z'), '2025-01-01T18:00:00+01:00');
});

test('időzóna-váltás napján hajnalban a váltás előtti eltolás', () => {
  assert.equal(budapestIso('2026-10-25T01:30'), '2026-10-25T01:30:00+02:00');
  assert.equal(budapestIso('2026-03-29T01:30'), '2026-03-29T01:30:00+01:00');
});

test('a Google-eseményadat befejezése: kezdés + 4 óra, de legkésőbb 21:00', async () => {
  const { eventJsonLd } = await import('./storeInfo.js');
  const end = (date) => eventJsonLd({ name: 'x', date, store: 'debrecen', category: 'Pokémon TCG' }, 'id').endDate.slice(11, 16);
  assert.equal(end('2026-12-02T14:00'), '18:00');
  assert.equal(end('2026-12-02T17:30'), '21:00');
  assert.equal(end('2026-12-02T20:30'), '21:00');
  assert.equal(end('2026-12-02T21:30'), '22:30', 'zárás utáni (kivételes) kezdésnél 1 óra');
});

test('nevezési díj: forintban a Google-jelölésben; Riftboundnál és üresen nincs ár', async () => {
  const { eventJsonLd } = await import('./storeInfo.js');
  const offers = (e) => eventJsonLd({ name: 'x', date: '2026-12-20T14:00', store: 'debrecen', ...e }, 'id').offers;
  assert.deepEqual([offers({ category: 'Magic: The Gathering', price: 2500 }).price, offers({ category: 'Magic: The Gathering', price: 2500 }).priceCurrency], [2500, 'HUF']);
  assert.equal(offers({ category: 'Riftbound', price: 2500 }).price, undefined, 'a Riftbound ára a saját oldalukon van');
  assert.equal(offers({ category: 'Magic: The Gathering' }).price, undefined);
  assert.equal(offers({ category: 'Magic: The Gathering', price: 0 }).price, undefined);
});

test('előrendelés: Product-jelölés az árral, ár nélkül nincs', async () => {
  const { preorderJsonLd } = await import('./storeInfo.js');
  const ld = preorderJsonLd({ id: 'abc', name: 'ETB', category: 'Pokémon TCG', price: 21990, remaining: 3 });
  assert.equal(ld['@type'], 'Product');
  assert.deepEqual([ld.offers.price, ld.offers.priceCurrency, ld.offers.availability], [21990, 'HUF', 'https://schema.org/PreOrder']);
  assert.match(ld.offers.url, /\/elorendeles\?termek=abc$/);
  assert.equal(preorderJsonLd({ id: 'abc', name: 'ETB', price: 100, remaining: 0 }).offers.availability, 'https://schema.org/SoldOut');
  assert.equal(preorderJsonLd({ id: 'abc', name: 'ETB', price: null }), null);
});
