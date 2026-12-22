import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

const { markReadyForPickup, readyProblem, orderReadyMail } = await import('./orderReady.js');
const { parseThanksQuery, canViewOrder, thanksSummary, pickupNotes } = await import('./thanks.js');
const { hoursText } = await import('./storeDetails.js');
const { ORDERS } = await import('./orders.js');

let mongod;
let client;
let db;
before(async () => { mongod = await MongoMemoryServer.create(); client = await MongoClient.connect(mongod.getUri()); db = client.db('teszt'); });
after(async () => { await client?.close(); await mongod?.stop(); });

const order = (extra = {}) => ({
  _id: new ObjectId(),
  orderNumber: 'T261222-ABCDE',
  status: 'paid',
  items: [{ productId: 'p1', name: 'Booster <b>', unitPriceHuf: 2000, quantity: 2 }],
  shipping: { type: 'pickup', store: 'miskolc', feeHuf: 0 },
  customer: { name: 'Teszt Elek', email: 'elek@pelda.hu', phone: '+36301234567', billingAddress: { city: 'Debrecen' } },
  totalHuf: 4000,
  stripeSessionId: 'cs_test_a1b2c3d4e5f6',
  accountId: 'acc123',
  ...extra,
});

test('köszönő oldal: a puszta rendelésszám nem elég', () => {
  const o = order();
  assert.equal(canViewOrder(o, {}), false);
  assert.equal(canViewOrder(o, { sessionId: 'cs_test_masik00000' }), false);
  assert.equal(canViewOrder(o, { accountId: 'masik' }), false);
  assert.equal(canViewOrder(o, { sessionId: 'cs_test_a1b2c3d4e5f6' }), true);
  assert.equal(canViewOrder(o, { accountId: 'acc123' }), true);
  assert.equal(canViewOrder(order({ accountId: null }), { accountId: 'acc123' }), false);
  assert.equal(canViewOrder(order({ stripeSessionId: null }), { sessionId: 'cs_test_a1b2c3d4e5f6' }), false);
  assert.equal(canViewOrder(null, { sessionId: 'cs_test_a1b2c3d4e5f6' }), false);
});

test('köszönő oldal: csak érvényes paraméterek mennek tovább', () => {
  assert.deepEqual(parseThanksQuery({ rendeles: 'T261222-ABCDE', session_id: 'cs_test_a1b2c3d4e5f6' }), { number: 'T261222-ABCDE', sessionId: 'cs_test_a1b2c3d4e5f6', cancelled: false });
  assert.deepEqual(parseThanksQuery({ rendeles: "T1'; drop", session_id: '{CHECKOUT_SESSION_ID}' }), { number: null, sessionId: null, cancelled: false });
  assert.equal(parseThanksQuery({ megszakitva: '1' }).cancelled, true);
  assert.equal(parseThanksQuery({ rendeles: ['T261222-ABCDE', 'x'] }).number, 'T261222-ABCDE');
});

test('köszönő oldal: az összegzésben nincs személyes adat', () => {
  const sum = thanksSummary(order(), [{ _id: 'p1', kind: 'stock', images: ['/a.webp'] }]);
  const text = JSON.stringify(sum);
  for (const secret of ['elek@pelda.hu', '+36301234567', 'Teszt Elek', 'Debrecen', 'cs_test_', 'acc123']) assert.ok(!text.includes(secret), secret);
  assert.equal(sum.totalHuf, 4000);
  assert.equal(sum.items[0].lineHuf, 4000);
  assert.equal(sum.store.name, 'Tavern Miskolc');
  assert.match(sum.store.hours, /Szo 10:00–21:00/);
  assert.equal(sum.pickup[0].kind, 'stock');
});

test('átvétel ideje: készletről rögtön, előrendelésnél a megjelenéskor', () => {
  const notes = pickupNotes([{ kind: 'stock' }, { kind: 'preorder', releaseDate: '2027-01-15' }]);
  assert.equal(notes.length, 2);
  assert.match(notes[0].text, /következő nyitvatartási/);
  assert.match(notes[1].text, /2027-01-15/);
});

test('nyitvatartás szövegesen, hétfőtől', () => {
  assert.equal(hoursText({ 0: ['11:00', '20:00'], 1: null, 2: null, 3: ['15:00', '21:00'], 4: ['15:00', '21:00'], 5: ['15:00', '21:00'], 6: ['10:00', '21:00'] }), 'Sze–P 15:00–21:00 · Szo 10:00–21:00 · V 11:00–20:00 · H–K zárva');
  assert.equal(hoursText(null), '');
});

test('átvehető: jogosultság és állapot', () => {
  const o = order();
  assert.equal(readyProblem({ role: 'admin', features: [] }, o).status, 404);
  assert.equal(readyProblem({ role: 'admin', features: ['orders'], allowedStores: ['debrecen'] }, o).status, 404);
  assert.equal(readyProblem({ role: 'admin', features: ['orders'], allowedStores: ['miskolc'] }, o), null);
  assert.equal(readyProblem({ role: 'owner' }, o), null);
  assert.equal(readyProblem({ role: 'owner' }, order({ status: 'pending_payment' })).status, 409);
  assert.equal(readyProblem({ role: 'owner' }, order({ handedOverAt: new Date() })).status, 409);
  assert.equal(readyProblem({ role: 'owner' }, order({ shipping: { type: 'home_delivery', store: 'miskolc' } })).status, 409);
  assert.equal(readyProblem({ role: 'owner' }, null).status, 404);
});

test('átvehető: a levél csak egyszer megy ki, párhuzamos kattintásnál sem', async () => {
  const o = order();
  await db.collection(ORDERS).insertOne(o);
  const sent = [];
  const send = async (mail) => { await new Promise(r => setTimeout(r, 20)); sent.push(mail); };
  const results = await Promise.all([markReadyForPickup(db, o, { send }), markReadyForPickup(db, o, { send }), markReadyForPickup(db, o, { send })]);
  assert.equal(sent.length, 1);
  assert.equal(results.filter(r => r.sent).length, 1);
  assert.equal(results.filter(r => r.already).length, 2);
  const saved = await db.collection(ORDERS).findOne({ _id: o._id });
  assert.ok(saved.readyEmailSentAt instanceof Date && saved.readyForPickupAt instanceof Date);
  const again = await markReadyForPickup(db, saved, { send });
  assert.equal(again.already, true);
  assert.equal(sent.length, 1);
});

test('átvehető: sikertelen küldés után újra lehet próbálni', async () => {
  const o = order({ orderNumber: 'T261222-FGHJK' });
  await db.collection(ORDERS).insertOne(o);
  const fail = await markReadyForPickup(db, o, { send: async () => { throw new Error('smtp'); } });
  assert.ok(fail.error);
  assert.equal((await db.collection(ORDERS).findOne({ _id: o._id })).readyEmailSentAt, null);
  const ok = await markReadyForPickup(db, o, { send: async () => {} });
  assert.equal(ok.sent, true);
});

test('átvehető: nem fizetett rendelésnél nem megy ki', async () => {
  const o = order({ orderNumber: 'T261222-LMNPQ', status: 'expired' });
  await db.collection(ORDERS).insertOne(o);
  const sent = [];
  const r = await markReadyForPickup(db, o, { send: async (m) => sent.push(m) });
  assert.equal(r.sent, false);
  assert.equal(sent.length, 0);
});

test('átvehető levél: rendelésszám, tételek, bolt, kiszűrt HTML', () => {
  const mail = orderReadyMail(order());
  assert.match(mail.subject, /T261222-ABCDE/);
  assert.match(mail.html, /Booster &lt;b&gt;/);
  assert.match(mail.html, /Tavern Miskolc/);
  assert.match(mail.html, /Nagy Imre u\. 17/);
  assert.match(mail.html, /Nyitvatartás/);
});
