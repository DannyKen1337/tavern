import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const plain = (await db.collection('users').insertOne({ username: 'Szervezo', email: 's@x.hu', password: 'x', role: 'admin', features: ['preorders'], lastSeenChangelog: '9999' })).insertedId;
const miskolci = (await db.collection('users').insertOne({ username: 'Miskolci', email: 'm@x.hu', password: 'x', role: 'admin', features: ['orders'], allowedStores: ['miskolc'], lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const plainTok = await token(plain, 'Szervezo', 'admin');
const miskolciTok = await token(miskolci, 'Miskolci', 'admin');
const prod = (await db.collection('preorder_products').insertOne({ name: 'Webshop ETB', category: 'Pokémon TCG', price: 21990, stock: 3, isOpen: true, shopEnabled: true, createdAt: new Date() })).insertedId;
const post = (url, body, cookie) => fetch(`${BASE}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: `tavern_session=${cookie}` } : {}) }, body: JSON.stringify(body) });
const order = { items: [{ productId: String(prod), quantity: 2, price: 1 }], shipping: { type: 'pickup', store: 'debrecen' }, customer: { name: 'Teszt Elek', email: 'elek@example.com', phone: '+36301234567' }, acceptTerms: true, totalHuf: 2 };

const b = await browser();
try {
  const res = await post('/api/shop/checkout', order);
  const body = await res.json();
  ok(res.status === 200 && body.mock === true && /\/api\/shop\/mock-pay\?session=cs_mock_/.test(body.checkoutUrl || ''), `fizetés indítása próbamódban (${res.status} ${body.error || ''})`);
  const saved = await db.collection('orders').findOne({ orderNumber: body.orderNumber });
  ok(saved?.status === 'pending_payment' && saved.totalHuf === 43980 && saved.items[0].unitPriceHuf === 21990, `a végösszeg a szerveren számolva: 43 980 Ft (${saved?.totalHuf})`);
  ok((await db.collection('preorder_products').findOne({ _id: prod })).reservedStock === 2, '2 darab 30 percre félretéve');
  const tooMany = await post('/api/shop/checkout', { ...order, items: [{ productId: String(prod), quantity: 2 }] });
  ok(tooMany.status === 409, `a maradék 1 darabnál többet nem lehet lefoglalni (${tooMany.status})`);

  const pay = await fetch(body.checkoutUrl, { redirect: 'manual' });
  ok(pay.status === 303 && /\/rendeles\/koszonjuk\?rendeles=/.test(pay.headers.get('location') || ''), 'próbafizetés → köszönő oldal');
  const paid = await db.collection('orders').findOne({ _id: saved._id });
  const p = await db.collection('preorder_products').findOne({ _id: prod });
  ok(paid.status === 'paid' && p.stock === 1 && p.reservedStock === 0, `fizetve, a készlet végleg levonva (készlet ${p.stock}, foglalt ${p.reservedStock})`);
  ok(paid.invoiceState === 'not_configured' && !paid.billingoInvoiceId, 'Billingo kulcs nélkül nincs számla, a rendelés fizetett marad');
  await fetch(body.checkoutUrl, { redirect: 'manual' });
  ok((await db.collection('preorder_products').findOne({ _id: prod })).stock === 1, 'a második jelzés nem von le újra készletet');
  const thanks = await (await fetch(`${BASE}${new URL(pay.headers.get('location'), BASE).pathname}${new URL(pay.headers.get('location'), BASE).search}`)).text();
  ok(/Köszönjük a rendelésed!/.test(thanks) && thanks.includes(body.orderNumber), 'a köszönő oldal a rendelésszámmal');

  const hook = await fetch(`${BASE}/api/webhooks/stripe`, { method: 'POST', body: '{}' });
  ok(hook.status === 503, `webhook titok nélkül nem dolgoz fel (${hook.status})`);

  const list = await (await fetch(`${BASE}/api/admin-orders?invoice=missing`, { headers: { Cookie: `tavern_session=${tok}` } })).json();
  ok(list.orders?.length === 1 && list.orders[0].invoiceMissing === true && list.billingoConfigured === false, 'admin: a hiányzó számlás rendelés a listában');
  const denied = await fetch(`${BASE}/api/admin-orders`, { headers: { Cookie: `tavern_session=${plainTok}` } });
  ok(denied.status === 403, `„Rendelések és számlák” jog nélkül 403 (${denied.status})`);
  const otherStore = await (await fetch(`${BASE}/api/admin-orders`, { headers: { Cookie: `tavern_session=${miskolciTok}` } })).json();
  ok(Array.isArray(otherStore.orders) && otherStore.orders.length === 0 && otherStore.stores.join() === 'miskolc', 'a miskolci szervező nem látja a debreceni rendelést');
  const otherRetry = await post(`/api/admin-orders/${saved._id}/retry-invoice`, {}, miskolciTok);
  ok(otherRetry.status === 404, `más bolt rendelésére nem próbálhat számlát (${otherRetry.status})`);
  const retry = await post(`/api/admin-orders/${saved._id}/retry-invoice`, {}, tok);
  const retryBody = await retry.json();
  ok(retry.status === 503 && /Billingo kulcs még nincs beállítva/.test(retryBody.error || ''), `újrapróbálás kulcs nélkül: érthető üzenet (${retryBody.error})`);

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin/rendelesek`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector('[data-rendelesek]', { timeout: 60000 });
  await a.waitForFunction((n) => document.body.innerText.includes(n), { timeout: 30000 }, body.orderNumber);
  ok(!(await a.$('[data-szamla-hianyzik]')) && !!(await a.$('[data-billingo-nincs]')), 'admin oldal: Billingo nélkül egy sor figyelmeztetés, soronkénti „Nincs számla” jelvény nélkül');
  await a.evaluate((n) => document.querySelector(`[data-rendeles-kartya="${n}"]`)?.click(), body.orderNumber);
  await a.waitForSelector('[data-rendeles-reszletek]', { timeout: 10000 }).catch(() => {});
  const det = await a.evaluate(() => document.querySelector('[data-rendeles-reszletek]')?.innerText || '');
  ok(/Webshop ETB[\s\S]*2 × 21\s990/.test(det) && /számlázás még nincs bekapcsolva/.test(det) && !(await a.$('[data-szamla-ujra]')), 'részletek: tételek, és Billingo nélkül a számla pótlása helyett magyarázat');
  const ph = await page(b, tok, 402, 874);
  await ph.goto(`${BASE}/admin/rendelesek`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-rendeles-kartya]', { timeout: 60000 }).catch(() => {});
  ok(!!(await ph.$('[data-rendeles-kartya]')), 'telefonon kártyás lista');
  const q = await page(b, plainTok, 1280, 900);
  await q.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await wait(800);
  ok(!(await q.$('a[href="/admin/rendelesek"]')), 'jog nélkül nincs „Rendelések” menüpont');
  console.log('  böngészőhibák:', [...a.errs, ...ph.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
