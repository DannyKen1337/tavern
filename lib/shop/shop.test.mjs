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

const { hufToFiller, fillerToHuf, STRIPE_MIN_HUF } = await import('./money.js');
const { normalizeCartItems, priceOrder } = await import('./pricing.js');
const { resolveShipping } = await import('./shipping.js');
const { reserveStock, releaseStock } = await import('./stock.js');
const { createPendingOrder, handleStripeEvent, releaseExpiredReservations, ensureShopIndexes, ORDERS } = await import('./orders.js');
const { issueInvoiceForOrder } = await import('./invoice.js');
const { retryInvoice } = await import('./retryInvoice.js');
const { canSeeOrders, orderStoresFor, canManageOrder, orderListFilter } = await import('./orderAccess.js');
const { checkoutSessionParams, verifyStripeSignature, signStripePayload, formEncode, paymentMode } = await import('../stripe.js');
const { invoicePayload, isBillingoConfigured, createPaidInvoice } = await import('../billingo.js');

let mongod, client, db;
before(async () => {
  mongod = await MongoMemoryServer.create();
  client = await new MongoClient(mongod.getUri()).connect();
  db = client.db('shop');
  await ensureShopIndexes(db);
});
after(async () => { await client.close(); await mongod.stop(); });

const product = async (extra = {}) => {
  const doc = { name: 'Prismatic ETB', category: 'Pokémon TCG', price: 21990, isOpen: true, shopEnabled: true, stock: 5, reservedStock: 0, ...extra };
  const { insertedId } = await db.collection('preorder_products').insertOne(doc);
  return { ...doc, _id: insertedId };
};
const pickup = { type: 'pickup', store: 'debrecen', feeHuf: 0, pointId: null, address: null };
const customer = { name: 'Teszt Elek', email: 'elek@example.com', phone: '+36301234567' };
const fakeBilling = (impl) => {
  const calls = [];
  return { calls, isConfigured: () => true, createPaidInvoice: async (order) => { calls.push(order.orderNumber); return impl ? impl(order) : { id: `inv-${order.orderNumber}`, url: `https://billingo.example/${order.orderNumber}` }; } };
};
const paidEvent = (order, type = 'checkout.session.completed') => ({ type, data: { object: { id: `cs_test_${order._id}`, client_reference_id: String(order._id), metadata: { orderId: String(order._id) }, payment_status: 'paid', payment_intent: 'pi_1', customer_details: { name: 'Teszt Elek', address: { country: 'HU', postal_code: '4024', city: 'Debrecen', line1: 'Piac u. 1.' } } } } });

test('forint → fillér: egész forint ×100, minden más hiba', () => {
  assert.equal(hufToFiller(12990), 1299000);
  assert.equal(hufToFiller(0), 0);
  assert.equal(fillerToHuf(1299000), 12990);
  for (const bad of [12.5, -1, '100', NaN, Infinity, 1e12]) assert.throws(() => hufToFiller(bad), RangeError, String(bad));
  assert.throws(() => fillerToHuf(1050));
});

test('kosár: csak termék és darab, összevonva, korlátokkal', () => {
  assert.deepEqual(normalizeCartItems([{ productId: 'A'.repeat(24), quantity: 1, price: 1 }, { productId: 'a'.repeat(24), quantity: 2 }]).items, [{ productId: 'a'.repeat(24), quantity: 3 }]);
  for (const bad of [[], null, [{ productId: 'x', quantity: 1 }], [{ productId: 'a'.repeat(24), quantity: 0 }], [{ productId: 'a'.repeat(24), quantity: 1.5 }], [{ productId: 'a'.repeat(24), quantity: 11 }]]) assert.ok(normalizeCartItems(bad).error, JSON.stringify(bad));
});

test('árszámítás: az ár mindig az adatbázisból, a böngésző ára nem számít', () => {
  const p = { _id: new ObjectId(), name: 'Booster box', price: 45000, isOpen: true, shopEnabled: true, perPersonLimit: 2 };
  const items = [{ productId: String(p._id), quantity: 2, unitPriceHuf: 1, price: 1 }];
  const r = priceOrder([p], items, { feeHuf: 1290 });
  assert.deepEqual(r.lines, [{ productId: String(p._id), name: 'Booster box', unitPriceHuf: 45000, quantity: 2 }]);
  assert.equal(r.totalHuf, 91290);
  assert.ok(priceOrder([p], [{ productId: String(p._id), quantity: 3 }], pickup).error, 'a személyenkénti limit');
  assert.ok(priceOrder([{ ...p, shopEnabled: false }], items, pickup).error, 'webshopban nem engedélyezett');
  assert.ok(priceOrder([{ ...p, isOpen: false }], items, pickup).error, 'lezárt termék');
  assert.ok(priceOrder([{ ...p, price: 12.5 }], items, pickup).error, 'nem egész ár');
  assert.ok(priceOrder([{ ...p, price: STRIPE_MIN_HUF - 1, perPersonLimit: 0 }], [{ productId: String(p._id), quantity: 1 }], pickup).error, 'a Stripe legkisebb összege');
});

test('átvétel: csak engedélyezett mód és a termék boltja', () => {
  const p = { name: 'X', stores: ['miskolc'] };
  assert.equal(resolveShipping({ type: 'pickup', store: 'miskolc' }, [p], {}).shipping.feeHuf, 0);
  assert.ok(resolveShipping({ type: 'pickup', store: 'debrecen' }, [p], {}).error);
  assert.ok(resolveShipping({ type: 'parcel_locker', store: 'miskolc', pointId: 'X1' }, [p], {}).error, 'kikapcsolva');
  const on = { SHOP_PARCEL_LOCKER: 'true', SHOP_PARCEL_LOCKER_FEE_HUF: '1290' };
  assert.equal(resolveShipping({ type: 'parcel_locker', store: 'miskolc', pointId: 'HU123' }, [p], on).shipping.feeHuf, 1290);
  assert.ok(resolveShipping({ type: 'parcel_locker', store: 'miskolc' }, [p], on).error, 'automata nélkül');
});

test('Stripe fizetőoldal: fillérben, forintban, 30 perces lejárattal, rendelésszámmal', () => {
  const order = { _id: new ObjectId(), orderNumber: 'T261218-ABCDE', items: [{ productId: 'p', name: 'ETB', unitPriceHuf: 21990, quantity: 2 }], shipping: { type: 'parcel_locker', store: 'debrecen', feeHuf: 1290 }, customer, totalHuf: 45270 };
  const expiresAt = new Date('2026-12-18T12:30:00Z');
  const p = checkoutSessionParams(order, { baseUrl: 'https://www.tavern.hu/', expiresAt });
  assert.equal(p.mode, 'payment');
  assert.equal(p.currency, 'huf');
  assert.equal(p.line_items[0].price_data.unit_amount, 2199000);
  assert.equal(p.shipping_options[0].shipping_rate_data.fixed_amount.amount, 129000);
  assert.equal(p.expires_at, Math.floor(expiresAt.getTime() / 1000));
  assert.equal(p.client_reference_id, String(order._id));
  assert.equal(p.metadata.orderNumber, 'T261218-ABCDE');
  assert.equal(p.customer_email, customer.email);
  assert.equal(formEncode(p).get('line_items[0][price_data][unit_amount]'), '2199000');
});

test('fizetési mód: kulcs nélkül ki, próbamód csak kérésre és nem élesben', () => {
  assert.equal(paymentMode({}), 'off');
  assert.equal(paymentMode({ SHOP_MOCK_MODE: 'true' }), 'mock');
  assert.equal(paymentMode({ SHOP_MOCK_MODE: 'true', VERCEL_ENV: 'production' }), 'off');
  assert.equal(paymentMode({ STRIPE_SECRET_KEY: 'sk_test_x' }), 'stripe');
});

test('Stripe webhook aláírás: jó, hamis, lejárt', () => {
  const payload = JSON.stringify({ type: 'checkout.session.completed' });
  const now = Date.now();
  const header = signStripePayload(payload, 'whsec_teszt', Math.floor(now / 1000));
  assert.equal(verifyStripeSignature(payload, header, 'whsec_teszt', { now }), true);
  assert.equal(verifyStripeSignature(`${payload} `, header, 'whsec_teszt', { now }), false);
  assert.equal(verifyStripeSignature(payload, header, 'whsec_mas', { now }), false);
  assert.equal(verifyStripeSignature(payload, header, 'whsec_teszt', { now: now + 10 * 60000 }), false);
  assert.equal(verifyStripeSignature(payload, '', 'whsec_teszt', { now }), false);
});

test('párhuzamos foglalás: az utolsó darabot csak egy vásárló kapja meg', async () => {
  const p = await product({ stock: 1 });
  const items = [{ productId: String(p._id), quantity: 1 }];
  const results = await Promise.all(Array.from({ length: 8 }, () => reserveStock(db, items)));
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal((await db.collection('preorder_products').findOne({ _id: p._id })).reservedStock, 1);
  await releaseStock(db, items);
  assert.equal((await db.collection('preorder_products').findOne({ _id: p._id })).reservedStock, 0);
});

test('foglalás: ha egy tétel nem fér bele, a többi is visszakerül; az előrendelők darabjai is számítanak', async () => {
  const a = await product({ stock: 3 });
  const b = await product({ stock: 1 });
  const r = await reserveStock(db, [{ productId: String(a._id), quantity: 2 }, { productId: String(b._id), quantity: 2 }]);
  assert.equal(r.ok, false);
  assert.equal((await db.collection('preorder_products').findOne({ _id: a._id })).reservedStock, 0);
  const committed = new Map([[String(a._id), 2]]);
  assert.equal((await reserveStock(db, [{ productId: String(a._id), quantity: 2 }], { committed })).ok, false);
  assert.equal((await reserveStock(db, [{ productId: String(a._id), quantity: 1 }], { committed })).ok, true);
  const unlimited = await product({ stock: null });
  assert.equal((await reserveStock(db, [{ productId: String(unlimited._id), quantity: 10 }])).ok, true);
});

const newOrder = async (p, qty = 1) => {
  await reserveStock(db, [{ productId: String(p._id), quantity: qty }]);
  return createPendingOrder(db, { lines: [{ productId: String(p._id), name: p.name, unitPriceHuf: p.price, quantity: qty }], shipping: pickup, customer, totalHuf: p.price * qty });
};

test('webhook: a fizetés egyszer von le készletet és egyszer számláz, akárhányszor jön', async () => {
  const p = await product({ stock: 5 });
  const order = await newOrder(p, 2);
  const billing = fakeBilling();
  let paidCalls = 0;
  const deps = { afterPaid: async (o) => { paidCalls++; await issueInvoiceForOrder(db, o._id, { billingo: billing }); } };
  const first = await handleStripeEvent(db, paidEvent(order), deps);
  const again = await handleStripeEvent(db, paidEvent(order), deps);
  const parallel = await Promise.all([handleStripeEvent(db, paidEvent(order), deps), handleStripeEvent(db, paidEvent(order, 'checkout.session.async_payment_succeeded'), deps)]);
  assert.equal(first.action, 'paid');
  assert.equal(again.action, 'already_processed');
  assert.ok(parallel.every(r => r.action === 'already_processed'));
  assert.equal(paidCalls, 1);
  assert.equal(billing.calls.length, 1);
  const prod = await db.collection('preorder_products').findOne({ _id: p._id });
  assert.deepEqual([prod.stock, prod.reservedStock], [3, 0]);
  const saved = await db.collection(ORDERS).findOne({ _id: order._id });
  assert.equal(saved.status, 'paid');
  assert.equal(saved.billingoInvoiceId, `inv-${order.orderNumber}`);
  assert.equal(saved.customer.billingAddress.city, 'Debrecen');
  assert.equal(saved.stripePaymentIntentId, 'pi_1');
});

test('webhook: lejárt fizetés felszabadítja a foglalást, utána a késő „fizetett” jelzés is rendben lesz', async () => {
  const p = await product({ stock: 2 });
  const order = await newOrder(p, 1);
  const expired = await handleStripeEvent(db, { type: 'checkout.session.expired', data: { object: { id: 'cs_x', client_reference_id: String(order._id) } } }, {});
  assert.equal(expired.action, 'expired');
  assert.equal((await db.collection('preorder_products').findOne({ _id: p._id })).reservedStock, 0);
  const again = await handleStripeEvent(db, { type: 'checkout.session.expired', data: { object: { client_reference_id: String(order._id) } } }, {});
  assert.equal(again.action, 'already_processed');
  const logged = [];
  const late = await handleStripeEvent(db, paidEvent(order), { logError: async (src) => logged.push(src) });
  assert.equal(late.action, 'paid');
  const prod = await db.collection('preorder_products').findOne({ _id: p._id });
  assert.deepEqual([prod.stock, prod.reservedStock], [1, 0]);
  assert.equal(logged.length, 1);
});

test('lejárt foglalások takarítása (ha a webhook nem jött meg)', async () => {
  const p = await product({ stock: 4 });
  const order = await newOrder(p, 3);
  assert.equal(await releaseExpiredReservations(db, { now: new Date(Date.now() + 20 * 60000) }), 0);
  assert.equal(await releaseExpiredReservations(db, { now: new Date(Date.now() + 45 * 60000) }) >= 1, true);
  assert.equal((await db.collection(ORDERS).findOne({ _id: order._id })).status, 'expired');
  assert.equal((await db.collection('preorder_products').findOne({ _id: p._id })).reservedStock, 0);
});

test('számla: Billingo nélkül nem hív semmit, hibánál a rendelés fizetett marad és naplózódik', async () => {
  const p = await product();
  const order = await newOrder(p);
  await handleStripeEvent(db, paidEvent(order), {});
  const off = { isConfigured: () => false, createPaidInvoice: async () => { throw new Error('nem hívható'); } };
  assert.equal((await issueInvoiceForOrder(db, order._id, { billingo: off })).code, 'not_configured');
  const logged = [];
  const broken = fakeBilling(() => { throw new Error('Billingo hiba (500)'); });
  const r = await issueInvoiceForOrder(db, order._id, { billingo: broken, logError: async (src, err) => logged.push([src, err.message]) });
  assert.equal(r.code, 'failed');
  const saved = await db.collection(ORDERS).findOne({ _id: order._id });
  assert.deepEqual([saved.status, saved.invoiceState, saved.billingoInvoiceId], ['paid', 'failed', null]);
  assert.deepEqual(logged, [['billingo', 'Billingo hiba (500)']]);
});

test('számla újrapróbálása: egyszerre két kattintásra is csak egy számla', async () => {
  const p = await product();
  const order = await newOrder(p);
  await handleStripeEvent(db, paidEvent(order), {});
  const billing = fakeBilling(async (o) => { await new Promise(r => setTimeout(r, 50)); return { id: `inv-${o.orderNumber}`, url: null }; });
  const fresh = await db.collection(ORDERS).findOne({ _id: order._id });
  const results = await Promise.all([retryInvoice(db, fresh, { billingo: billing, adminName: 'Tulaj' }), retryInvoice(db, fresh, { billingo: billing, adminName: 'Tulaj' })]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(results.find(r => !r.ok).code, 'in_progress');
  assert.equal(billing.calls.length, 1);
  const done = await db.collection(ORDERS).findOne({ _id: order._id });
  assert.equal((await retryInvoice(db, done, { billingo: billing })).code, 'already_issued');
  const logs = await db.collection('audit_logs').find({ action: 'Számla újrapróbálása' }).toArray();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].adminName, 'Tulaj');
});

test('számla újrapróbálása: nem fizetett rendelésnél és kulcs nélkül nem enged', async () => {
  const p = await product();
  const order = await newOrder(p);
  const billing = fakeBilling();
  const pending = await retryInvoice(db, order, { billingo: billing });
  assert.deepEqual([pending.ok, pending.code, pending.status], [false, 'not_paid', 409]);
  for (const status of ['expired', 'cancelled', 'refunded']) assert.equal((await retryInvoice(db, { ...order, status }, { billingo: billing })).code, 'not_paid');
  assert.equal((await issueInvoiceForOrder(db, order._id, { billingo: billing })).code, 'not_paid');
  assert.equal(billing.calls.length, 0);
  const off = await retryInvoice(db, { ...order, status: 'paid' }, { billingo: { isConfigured: () => false } });
  assert.deepEqual([off.code, off.status], ['not_configured', 503]);
  assert.match(off.error, /Billingo kulcs/);
});

test('jogosultság: a tulajdonosnak mindig, a szervezőnek csak „Rendelések és számlák” joggal, a saját boltjaiban', () => {
  const owner = { role: 'owner' };
  const admin = { role: 'admin', features: [], allowedStores: null };
  const miskolci = { role: 'admin', features: ['orders'], allowedStores: ['miskolc'] };
  const mindenBolt = { role: 'admin', features: ['orders'], allowedStores: null };
  assert.equal(canSeeOrders(owner), true);
  assert.equal(canSeeOrders(admin), false);
  assert.equal(canSeeOrders({ role: 'admin', features: ['preorders', 'personalData'] }), false);
  assert.equal(canSeeOrders(null), false);
  assert.equal(canSeeOrders({ role: 'user', features: ['orders'] }), false);
  assert.deepEqual(orderStoresFor(owner).sort(), ['debrecen', 'jatekceh', 'miskolc']);
  assert.deepEqual(orderStoresFor(admin), []);
  assert.deepEqual(orderStoresFor(miskolci), ['miskolc']);
  assert.deepEqual(orderStoresFor(mindenBolt).sort(), ['debrecen', 'jatekceh', 'miskolc']);
  assert.equal(canManageOrder(miskolci, { shipping: { store: 'miskolc' } }), true);
  assert.equal(canManageOrder(miskolci, { shipping: { store: 'debrecen' } }), false);
  assert.equal(canManageOrder(admin, { shipping: { store: 'miskolc' } }), false);
});

test('lista szűrése: csak a kezelt boltok, keresés, állapot és számla szerint', async () => {
  await db.collection(ORDERS).deleteMany({});
  const mk = (n, store, extra = {}) => ({ orderNumber: n, status: 'paid', shipping: { store }, customer: { name: `Vevő ${n}`, email: `${n.toLowerCase()}@example.com` }, billingoInvoiceId: null, createdAt: new Date(), ...extra });
  await db.collection(ORDERS).insertMany([
    mk('T261218-AAAAA', 'miskolc'),
    mk('T261218-BBBBB', 'debrecen'),
    mk('T261218-CCCCC', 'miskolc', { billingoInvoiceId: 'inv1', invoiceState: 'issued' }),
    mk('T261218-DDDDD', 'miskolc', { status: 'pending_payment' }),
    mk('T261218-EEEEE', 'miskolc', { invoiceState: 'failed' }),
  ]);
  const find = async (q, stores) => (await db.collection(ORDERS).find(orderListFilter(q, stores)).toArray()).map(o => o.orderNumber).sort();
  assert.deepEqual(await find({}, ['miskolc']), ['T261218-AAAAA', 'T261218-CCCCC', 'T261218-DDDDD', 'T261218-EEEEE']);
  assert.deepEqual(await find({ store: 'debrecen' }, ['miskolc']), []);
  assert.deepEqual(await find({ invoice: 'missing' }, ['miskolc', 'debrecen']), ['T261218-AAAAA', 'T261218-BBBBB', 'T261218-EEEEE']);
  assert.deepEqual(await find({ invoice: 'failed' }, ['miskolc']), ['T261218-EEEEE']);
  assert.deepEqual(await find({ invoice: 'issued' }, ['miskolc']), ['T261218-CCCCC']);
  assert.deepEqual(await find({ status: 'pending_payment' }, ['miskolc']), ['T261218-DDDDD']);
  assert.deepEqual(await find({ q: 'bbbbb' }, ['miskolc', 'debrecen']), ['T261218-BBBBB']);
  assert.deepEqual(await find({ q: 'Vevő T261218-A' }, ['miskolc']), ['T261218-AAAAA']);
  assert.deepEqual(await find({ q: '.*' }, ['miskolc']), []);
  assert.deepEqual(await find({}, []), []);
});

test('Billingo: fizetett, bankkártyás számla a beállított áfával; kulcs nélkül nincs hívás', async () => {
  const order = { orderNumber: 'T261218-ABCDE', items: [{ name: 'ETB', unitPriceHuf: 21990, quantity: 2 }], shipping: { feeHuf: 1290 }, customer: { name: 'Teszt Elek', email: 'elek@example.com', billingAddress: { country: 'HU', postalCode: '4024', city: 'Debrecen', line1: 'Piac u. 1.' } } };
  const body = invoicePayload(order, 7, { blockId: 3, vat: 'AAM', today: '2026-12-18' });
  assert.deepEqual([body.type, body.payment_method, body.paid, body.currency, body.block_id, body.partner_id], ['invoice', 'bankcard', true, 'HUF', 3, 7]);
  assert.deepEqual(body.items.map(i => [i.unit_price, i.quantity, i.vat, i.unit_price_type]), [[21990, 2, 'AAM', 'gross'], [1290, 1, 'AAM', 'gross']]);
  assert.equal(isBillingoConfigured({}), false);
  assert.equal(isBillingoConfigured({ BILLINGO_API_KEY: 'k', BILLINGO_BLOCK_ID: '3' }), true);
  assert.equal(isBillingoConfigured({ BILLINGO_API_KEY: 'k', BILLINGO_BLOCK_ID: '3', BILLINGO_VAT: '99%' }), false);
  let called = 0;
  await assert.rejects(createPaidInvoice(order, { env: {}, fetchImpl: async () => { called++; } }), /nincs beállítva/);
  assert.equal(called, 0);
  const seen = [];
  const fetchImpl = async (url, opts) => {
    seen.push([opts.method || 'GET', url.replace('https://api.billingo.hu/v3', ''), opts.headers['X-API-KEY']]);
    const json = url.endsWith('/partners') ? { id: 11 } : url.endsWith('/documents') ? { id: 22, invoice_number: 'TAV-1' } : url.endsWith('/public-url') ? { public_url: 'https://billingo.example/22' } : {};
    return { ok: true, status: 200, json: async () => json };
  };
  const inv = await createPaidInvoice(order, { env: { BILLINGO_API_KEY: 'kulcs', BILLINGO_BLOCK_ID: '3', BILLINGO_VAT: 'AAM' }, fetchImpl, today: '2026-12-18' });
  assert.deepEqual(inv, { id: '22', url: 'https://billingo.example/22', number: 'TAV-1' });
  assert.deepEqual(seen.map(s => s.slice(0, 2)), [['POST', '/partners'], ['POST', '/documents'], ['GET', '/documents/22/public-url'], ['POST', '/documents/22/send']]);
  assert.ok(seen.every(s => s[2] === 'kulcs'));
});
