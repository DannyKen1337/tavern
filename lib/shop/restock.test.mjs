import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { sanitizeRestock, saveRestockRequest, notifyRestock, isOutOfStock, restockMail, RESTOCK, RESTOCK_EMAIL_LIMIT, RESTOCK_KEEP_DAYS } from './restock.js';
import { filterProducts, soldOutLast, relatedProducts, suggestedProducts } from './catalogView.js';
import { pickStore, firstError, readSavedStore, saveStore, STORE_KEY } from './checkoutStore.js';
import { consumeRateLimit } from '../rateLimit.js';
import { ARRIVAL_DAILY_MAX } from '../arrivalMail.js';

let mongod;
let client;
let db;
before(async () => { mongod = await MongoMemoryServer.create(); client = await MongoClient.connect(mongod.getUri()); db = client.db('teszt'); });
after(async () => { await client?.close(); await mongod?.stop(); });

const P = (id, extra = {}) => ({ id, category: 'Pokémon TCG', price: 1000, kind: 'stock', stores: [], free: 5, ...extra });

test('elfogyott termékek a lista végén, a sorrend egyébként marad', () => {
  const list = [P('a', { free: 0 }), P('b'), P('c', { free: 0 }), P('d', { free: null }), P('e')];
  assert.deepEqual(soldOutLast(list).map(p => p.id), ['b', 'd', 'e', 'a', 'c']);
  assert.deepEqual(filterProducts(list).map(p => p.id), ['b', 'd', 'e', 'a', 'c']);
  const priced = [P('x', { price: 500, free: 0 }), P('y', { price: 900 }), P('z', { price: 100 })];
  assert.deepEqual(filterProducts(priced, { sort: 'price-asc' }).map(p => p.id), ['z', 'y', 'x']);
  assert.deepEqual(list.map(p => p.id), ['a', 'b', 'c', 'd', 'e']);
});

test('további termékek: ugyanaz a játék, a termék nélkül, elfogyottak hátul', () => {
  const list = [P('cur'), P('o1', { free: 0 }), P('o2'), P('m', { category: 'Magic' }), P('o3'), P('o4'), P('o5')];
  assert.deepEqual(relatedProducts(list, list[0]).map(p => p.id), ['o2', 'o3', 'o4', 'o5']);
  assert.deepEqual(relatedProducts([P('cur')], P('cur')), []);
  assert.deepEqual(relatedProducts(list, P('q', { category: '' })), []);
  assert.deepEqual(suggestedProducts(list, 2).map(p => p.id), ['cur', 'o2']);
});

test('bolt automatikus kiválasztása', () => {
  assert.equal(pickStore(['miskolc']), 'miskolc');
  assert.equal(pickStore(['debrecen', 'miskolc'], '', 'miskolc'), 'miskolc');
  assert.equal(pickStore(['debrecen', 'miskolc'], '', 'jatekceh'), '');
  assert.equal(pickStore(['debrecen', 'miskolc'], 'debrecen', 'miskolc'), 'debrecen');
  assert.equal(pickStore(['debrecen'], 'miskolc', 'miskolc'), 'debrecen');
  assert.equal(pickStore([], 'debrecen', 'debrecen'), '');
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveStore(storage, 'miskolc');
  assert.equal(mem.get(STORE_KEY), 'miskolc');
  assert.equal(readSavedStore(storage), 'miskolc');
  assert.equal(readSavedStore({ getItem: () => { throw new Error('tiltva'); } }), '');
});

test('az első hibás mező a pénztár sorrendjében', () => {
  assert.equal(firstError({ phone: 'x', name: 'y' }), 'name');
  assert.equal(firstError({ terms: 'x', store: 'y' }), 'store');
  assert.equal(firstError({ form: 'x' }), 'form');
  assert.equal(firstError({}), null);
});

test('értesítő: érvényes termék és e-mail-cím kell', () => {
  const id = String(new ObjectId());
  assert.deepEqual(sanitizeRestock({ productId: id, email: ' Anna@Pelda.HU ' }), { productId: id, email: 'anna@pelda.hu' });
  assert.equal(sanitizeRestock({ productId: 'x', email: 'a@b.hu' }).field, 'productId');
  assert.equal(sanitizeRestock({ productId: id, email: 'nem-email' }).field, 'email');
  assert.equal(sanitizeRestock({ productId: id, email: `${'a'.repeat(200)}@b.hu` }).field, 'email');
  assert.ok(sanitizeRestock(null).error);
  assert.ok(sanitizeRestock([]).error);
  assert.equal(isOutOfStock({ stock: 3, reservedStock: 3 }), true);
  assert.equal(isOutOfStock({ stock: 3, reservedStock: 1 }, 2), true);
  assert.equal(isOutOfStock({ stock: 3, reservedStock: 1 }), false);
  assert.equal(isOutOfStock({ stock: null }), false);
});

test('értesítő: óránként legfeljebb 10 kérés egy címről', async () => {
  let ok = 0;
  for (let i = 0; i < RESTOCK_EMAIL_LIMIT + 3; i++) if (await consumeRateLimit(db, 'restock:valaki@pelda.hu', RESTOCK_EMAIL_LIMIT, 3600000)) ok++;
  assert.equal(ok, RESTOCK_EMAIL_LIMIT);
});

test('értesítő: egy címről egy termékre egy feliratkozás, 180 nap után magától törlődik', async () => {
  const productId = String(new ObjectId());
  assert.equal((await saveRestockRequest(db, { productId, email: 'a@pelda.hu' })).created, true);
  assert.equal((await saveRestockRequest(db, { productId, email: 'a@pelda.hu' })).created, false);
  assert.equal(await db.collection(RESTOCK).countDocuments({ productId }), 1);
  const ttl = (await db.collection(RESTOCK).indexes()).find(i => i.expireAfterSeconds);
  assert.equal(ttl.expireAfterSeconds, RESTOCK_KEEP_DAYS * 86400);
});

test('értesítő: csak készletfeltöltés után megy ki, egyszer, utána törlődik', async () => {
  const _id = new ObjectId();
  await db.collection('preorder_products').insertOne({ _id, name: 'Elfogyott doboz', category: 'Pokémon TCG', price: 9990, stock: 0, reservedStock: 0, isOpen: true, shopEnabled: true });
  for (const email of ['x@pelda.hu', 'y@pelda.hu']) await saveRestockRequest(db, { productId: String(_id), email });
  const sent = [];
  const send = async (m) => { sent.push(m); };
  assert.equal((await notifyRestock(db, _id, { send, siteUrl: 'https://www.tavern.hu' })).sent, 0);
  assert.equal(sent.length, 0);
  await db.collection('preorder_products').updateOne({ _id }, { $set: { stock: 4 } });
  assert.equal((await notifyRestock(db, _id, { send, siteUrl: 'https://www.tavern.hu' })).sent, 2);
  assert.deepEqual(sent.map(m => m.to).sort(), ['x@pelda.hu', 'y@pelda.hu']);
  assert.match(sent[0].subject, /Újra kapható: Elfogyott doboz/);
  assert.match(sent[0].html, /https:\/\/www\.tavern\.hu\/webshop\/pokemon\/elfogyott-doboz/);
  assert.equal(await db.collection(RESTOCK).countDocuments({ productId: String(_id) }), 0);
  assert.equal((await notifyRestock(db, _id, { send, siteUrl: '' })).sent, 0);
  assert.equal(sent.length, 2);
});

test('értesítő: hibás küldésnél megmarad, a napi keret felett nem megy ki', async () => {
  const _id = new ObjectId();
  await db.collection('preorder_products').insertOne({ _id, name: 'Keretes doboz', category: 'Magic: The Gathering', price: 5000, stock: 2, isOpen: true, shopEnabled: true });
  await saveRestockRequest(db, { productId: String(_id), email: 'z@pelda.hu' });
  const fail = await notifyRestock(db, _id, { send: async () => { throw new Error('smtp'); } });
  assert.equal(fail.sent, 0);
  assert.equal(await db.collection(RESTOCK).countDocuments({ productId: String(_id) }), 1);
  const now = new Date();
  await db.collection('rate_limits').insertMany(Array.from({ length: ARRIVAL_DAILY_MAX }, () => ({ key: 'arrival-mail', at: now })));
  const capped = await notifyRestock(db, _id, { send: async () => {} });
  assert.equal(capped.reason, 'daily_limit');
  assert.equal(await db.collection(RESTOCK).countDocuments({ productId: String(_id) }), 1);
});

test('értesítő levél: kiszűrt név', () => {
  const m = restockMail({ _id: new ObjectId(), name: '<b>Doboz</b>', category: 'Pokémon TCG', price: 1000 }, 'https://www.tavern.hu/');
  assert.match(m.html, /&lt;b&gt;Doboz/);
  assert.ok(!m.html.includes('<b>Doboz'));
});
