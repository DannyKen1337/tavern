import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'AtvehTulaj', email: 'ot@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const plain = (await db.collection('users').insertOne({ username: 'AtvehSzervezo', email: 'sz@x.hu', password: 'x', role: 'admin', features: ['preorders'], lastSeenChangelog: '9999' })).insertedId;
const miskolci = (await db.collection('users').insertOne({ username: 'AtvehMiskolc', email: 'mi@x.hu', password: 'x', role: 'admin', features: ['orders'], allowedStores: ['miskolc'], lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'AtvehTulaj', 'owner');
const plainTok = await token(plain, 'AtvehSzervezo', 'admin');
const miskolciTok = await token(miskolci, 'AtvehMiskolc', 'admin');
const stock = String((await db.collection('preorder_products').insertOne({ name: 'Átvételi ETB', category: 'Pokémon TCG', price: 21990, stock: 5, kind: 'stock', isOpen: true, shopEnabled: true, createdAt: new Date() })).insertedId);
const pre = String((await db.collection('preorder_products').insertOne({ name: 'Előrendelt booster box', category: 'Pokémon TCG', price: 54990, stock: 10, kind: 'preorder', releaseDate: '2027-02-14', isOpen: true, shopEnabled: true, createdAt: new Date() })).insertedId);
const post = (url, body, cookie) => fetch(`${BASE}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: `tavern_session=${cookie}` } : {}) }, body: JSON.stringify(body || {}) });
let ip = 0;
const buy = async (items, email) => {
  const r = await fetch(`${BASE}/api/shop/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.7.0.${++ip}` }, body: JSON.stringify({ items, shipping: { type: 'pickup', store: 'debrecen' }, customer: { name: 'Átvevő Anna', email, phone: '+36301112233' }, acceptTerms: true }) });
  const body = await r.json();
  const pay = await fetch(body.checkoutUrl, { redirect: 'manual' });
  return { body, location: pay.headers.get('location') || '' };
};
const mailsTo = async (smtp, email, n = 1) => { let list = []; for (let i = 0; i < 50 && list.length < n; i++) { list = (await smtp.mails()).filter(x => x.to.includes(email)); if (list.length < n) await wait(200); } return list; };

const smtp = await startSmtp();
const b = await browser();
try {
  const first = await buy([{ productId: stock, quantity: 1 }, { productId: pre, quantity: 1 }], 'anna@pelda.hu');
  const loc = new URL(first.location, BASE);
  ok(loc.pathname === '/rendeles/koszonjuk' && loc.searchParams.get('rendeles') === first.body.orderNumber && /^cs_mock_[a-f0-9]{24}$/.test(loc.searchParams.get('session_id') || ''), `a fizetés után a köszönő oldal a fizetés azonosítójával (${first.location})`);

  const p = await page(b, null, 1280, 900);
  await p.goto(`${BASE}${loc.pathname}${loc.search}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-koszono-tetelek]', { timeout: 60000 });
  const view = await p.evaluate(() => ({ text: document.body.innerText, font: getComputedStyle(document.querySelector('main')).fontFamily, num: getComputedStyle(document.querySelector('[data-vegosszeg]')).fontVariantNumeric }));
  ok(/Átvételi ETB/.test(view.text) && /Előrendelt booster box/.test(view.text) && /76\s980\sFt/.test(view.text), 'a köszönő oldalon a tételek és a végösszeg');
  ok(/Tavern Debrecen/.test(view.text) && /Gambrinus köz/.test(view.text) && /Szo 10:00–21:00/.test(view.text), 'a bolt neve, címe és nyitvatartása');
  ok(/következő nyitvatartási/.test(view.text) && /2027-02-14/.test(view.text) && view.text.includes(first.body.orderNumber), 'mikor jöhet érte (készlet, előrendelés), és a rendelésszám');
  ok(!view.text.includes('anna@pelda.hu') && !view.text.includes('+36301112233'), 'a köszönő oldalon nincs e-mail-cím és telefonszám');
  ok(/manrope/i.test(view.font) && /tabular-nums/.test(view.num), `ugyanaz a betű, mint a webshopon, táblázatos számokkal (${view.font.slice(0, 30)})`);
  ok(!!(await p.$('[data-webshop-lablec] a[href="/aszf"]')) && !!(await p.$('[data-fooldal-ikon][href="/"]')), 'a köszönő oldalon is ott a lábléc és a főoldal-link');
  await p.screenshot({ path: `${SHOTS}webshop-koszono.jpg`, quality: 70, fullPage: true });

  const bare = await (await fetch(`${BASE}/rendeles/koszonjuk?rendeles=${first.body.orderNumber}`)).text();
  ok(!/Átvételi ETB/.test(bare) && !/Végösszeg|data-koszono|data-rendelesszam/.test(bare) && /Köszönjük!/.test(bare), 'csak a rendelésszámmal semmi nem látszik a rendelésből, csak egy barátságos üzenet');
  const wrong = await (await fetch(`${BASE}/rendeles/koszonjuk?rendeles=${first.body.orderNumber}&session_id=cs_mock_000000000000000000000000`)).text();
  ok(!/Átvételi ETB/.test(wrong) && /Köszönjük!/.test(wrong), 'rossz fizetési azonosítóval sem');

  const order = await db.collection('orders').findOne({ orderNumber: first.body.orderNumber });
  const deny = await post(`/api/admin-orders/${order._id}/ready`, {}, plainTok);
  ok(deny.status === 403, `„Rendelések” jog nélkül 403 (${deny.status})`);
  const other = await post(`/api/admin-orders/${order._id}/ready`, {}, miskolciTok);
  ok(other.status === 404, `más bolt rendelésénél 404 (${other.status})`);
  const anon = await post(`/api/admin-orders/${order._id}/ready`, {});
  ok(anon.status === 401, `belépés nélkül 401 (${anon.status})`);
  const before = (await mailsTo(smtp, 'anna@pelda.hu', 1)).length;
  const [r1, r2] = await Promise.all([post(`/api/admin-orders/${order._id}/ready`, {}, tok), post(`/api/admin-orders/${order._id}/ready`, {}, tok)]);
  const j1 = await r1.json();
  const j2 = await r2.json();
  ok(r1.status === 200 && r2.status === 200 && [j1.already, j2.already].filter(Boolean).length === 1, `két gyors kattintásból egy levél (${r1.status} ${r2.status})`);
  const mails = await mailsTo(smtp, 'anna@pelda.hu', before + 1);
  await wait(600);
  const ready = (await smtp.mails()).filter(m => m.to.includes('anna@pelda.hu') && /Átveheted/.test(m.subject));
  ok(ready.length === 1 && ready[0].subject.includes(first.body.orderNumber) && /Gambrinus köz/.test(ready[0].text) && /Átvételi ETB/.test(ready[0].text) && /Nyitvatartás/.test(ready[0].text), `az „Átveheted” levél egyszer ment ki, rendelésszámmal, tételekkel, címmel, nyitvatartással (${ready.length}, ${mails.length})`);
  const saved = await db.collection('orders').findOne({ _id: order._id });
  ok(saved.readyForPickupAt instanceof Date && saved.readyEmailSentAt instanceof Date, 'readyForPickupAt és readyEmailSentAt elmentve');
  ok((await db.collection('audit_logs').countDocuments({ action: 'WEBSHOP ÁTVEHETŐ', details: new RegExp(first.body.orderNumber) })) === 1, 'naplózva, egyszer');
  const again = await (await post(`/api/admin-orders/${order._id}/ready`, {}, tok)).json();
  await wait(500);
  ok(again.already === true && (await smtp.mails()).filter(m => /Átveheted/.test(m.subject)).length === 1, 'újra megnyomva sem megy ki még egy levél');

  const second = await buy([{ productId: stock, quantity: 1 }], 'bela@pelda.hu');
  const pending = await (await fetch(`${BASE}/api/shop/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.7.1.1' }, body: JSON.stringify({ items: [{ productId: stock, quantity: 1 }], shipping: { type: 'pickup', store: 'debrecen' }, customer: { name: 'Fizetetlen Feri', email: 'feri@pelda.hu', phone: '+36301112244' }, acceptTerms: true }) })).json();
  const pendingOrder = await db.collection('orders').findOne({ orderNumber: pending.orderNumber });
  const notPaid = await post(`/api/admin-orders/${pendingOrder._id}/ready`, {}, tok);
  ok(notPaid.status === 409, `fizetetlen rendelésnél nem lehet (${notPaid.status})`);

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector(`[data-rendeles-kartya="${second.body.orderNumber}"]`, { timeout: 60000 });
  await a.click(`[data-rendeles-kartya="${second.body.orderNumber}"]`);
  await a.waitForSelector('[data-atveheto]', { visible: true, timeout: 10000 });
  await a.screenshot({ path: `${SHOTS}webshop-atveheto-drawer.jpg`, quality: 75 });
  await a.click('[data-atveheto]');
  await a.waitForSelector('[data-atveheto-kerdes]', { visible: true, timeout: 5000 });
  const ask = await a.$eval('[data-atveheto-kerdes]', e => e.innerText);
  ok(/Átveheted a rendelésed/.test(ask) && /Megérkezett/.test(ask) && /egyszer/.test(ask), 'megerősítés: melyik levél megy ki, és hogy a „Megérkezett” levél nem megy mellé');
  await a.click('[data-atveheto-ok]');
  await a.waitForSelector('[data-atveheto-kiment]', { visible: true, timeout: 15000 }).catch(() => {});
  const det = await a.evaluate(() => document.querySelector('[data-rendeles-reszletek]')?.innerText || '');
  ok(!!(await a.$('[data-atveheto-kiment]')) && !(await a.$('[data-atveheto]')) && /Átvehető, szóltunk/.test(det), 'a gomb helyén: szóltunk, mikor; az idővonalon is');
  ok((await mailsTo(smtp, 'bela@pelda.hu', 2)).some(m => /Átveheted/.test(m.subject)), 'Béla is megkapta a levelet');
  await a.screenshot({ path: `${SHOTS}webshop-atveheto-kesz.jpg`, quality: 75 });
} finally {
  await b.close();
  await smtp.close();
  await client.close();
}
summary();
