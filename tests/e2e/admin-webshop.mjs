import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const pre = (await db.collection('users').insertOne({ username: 'Elorendelos', email: 'p@x.hu', password: 'x', role: 'admin', features: ['preorders'], lastSeenChangelog: '9999' })).insertedId;
const liga = (await db.collection('users').insertOne({ username: 'Ligas', email: 'l@x.hu', password: 'x', role: 'admin', features: ['leagues'], lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const preTok = await token(pre, 'Elorendelos', 'admin');
const ligaTok = await token(liga, 'Ligas', 'admin');
await db.collection('preorder_products').insertMany([
  { name: 'Webshopos booster box', category: 'Pokémon TCG', price: 45990, stock: 4, kind: 'stock', isOpen: true, shopEnabled: true, reservedStock: 0, createdAt: new Date() },
  { name: 'Csak előrendelés', category: 'Pokémon TCG', price: 9990, stock: null, kind: 'preorder', isOpen: true, shopEnabled: false, reservedStock: 0, createdAt: new Date() },
]);
const get = (url, cookie) => fetch(`${BASE}${url}`, { headers: cookie ? { Cookie: `tavern_session=${cookie}` } : {}, redirect: 'manual' });

const b = await browser();
try {
  const st = await (await get('/api/admin-webshop/status', tok)).json();
  ok(st.payment === 'mock' && st.billingo === false && st.webhook === false && st.listedProducts === 1 && st.shipping?.[0]?.enabled === true, `állapot: próbamód, Billingo nélkül, 1 termék a boltban (${st.payment}, ${st.listedProducts})`);
  ok(!JSON.stringify(st).match(/sk_|whsec_|apiKey/i), 'az állapot nem ad ki kulcsot');
  ok((await get('/api/admin-webshop/status', ligaTok)).status === 403, 'webshop-jog nélkül az állapot 403');
  ok((await get('/api/admin-webshop/status')).status === 401, 'belépés nélkül 401');
  const old = await get('/admin/rendelesek', tok);
  ok([307, 308].includes(old.status) && /\/admin\/webshop\?nezet=rendelesek/.test(old.headers.get('location') || ''), `a régi Rendelések cím a Webshop Rendelések fülére visz (${old.status})`);

  const mk = (n, extra) => ({ orderNumber: n, createdAt: new Date(), status: 'paid', paidAt: new Date(), totalHuf: 45990, items: [{ productId: 'x', name: 'Webshopos booster box', unitPriceHuf: 45990, quantity: 1 }], shipping: { type: 'pickup', store: 'debrecen', feeHuf: 0 }, customer: { name: `Vevő ${n}`, email: `${n}@x.hu`, phone: '+36 30 123 4567' }, ...extra });
  await db.collection('orders').insertMany([{ orderId: 'TRV-1', status: 'Sikeresen átadva', total: 5400, created_at: new Date() }, { orderId: 'TRV-2', status: 'Sikeresen átadva', total: 25000, created_at: new Date() }]);
  await db.collection('orders').insertMany([mk('TV-001'), mk('TV-002'), mk('TV-003', { status: 'pending_payment', paidAt: null })]);
  const legacy = await get('/api/admin-orders', tok);
  const legacyJson = await legacy.json();
  ok(legacy.status === 200 && legacyJson.total === 3 && !JSON.stringify(legacyJson).includes('TRV-'), `a régi, rendelésszám nélküli rendelések nem rontják el a listát és nem látszanak (${legacy.status})`);
  const api = await (await get('/api/admin-orders?view=todo', tok)).json();
  ok(api.orders.length === 2 && api.counts.todo === 2 && api.counts.waiting === 1 && api.counts.handed === 0, `API: 2 átadásra vár, 1 fizetés folyamatban (${api.counts && JSON.stringify(api.counts)})`);

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector('[data-oldalsav]', { timeout: 60000 });
  ok(!!(await a.$('[data-oldalsav] a[href="/admin/webshop"]')) && !(await a.$('[data-oldalsav] a[href="/admin/rendelesek"]')), 'oldalsáv: „Webshop” menüpont, a külön „Rendelések” helyett');
  const targets = await a.$$eval('a[href="/admin/webshop"]', els => els.map(e => `${e.target}|${e.rel}`));
  ok(targets.length >= 2 && targets.every(t => t === '_blank|noopener'), `a Webshop minden admin linkje új lapon nyílik (${targets.join(', ')})`);
  await a.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2' });
  await a.waitForSelector('[data-webshop-ful]', { timeout: 60000 });
  const tabs = await a.$$eval('[data-webshop-ful]', els => els.map(e => e.dataset.webshopFul).join(','));
  ok(tabs === 'rendelesek,termekek', `két fül: Rendelések és Termékek (${tabs})`);
  ok(/Próbamód/.test(await a.$eval('[data-webshop-fejlec]', e => e.innerText)), 'felül egy mondatban: próbamód');
  const shell = await a.evaluate(() => ({ adminBar: !!document.querySelector('[data-oldalsav]'), bg: getComputedStyle(document.body).backgroundColor, brand: document.querySelector('header')?.innerText || '' }));
  ok(!shell.adminBar && shell.bg === 'rgb(238, 241, 245)' && /Tavern/.test(shell.brand) && /Webshop/.test(shell.brand), `önálló, világos teljes oldal saját fejléccel (${shell.bg})`);
  await a.waitForSelector('[data-rendeles-kartya]', { timeout: 30000 }).catch(() => {});
  const kpi = await a.$$eval('[data-kpi]', els => els.map(e => e.innerText.replace(/\s+/g, ' ')).join(' | '));
  ok(/Fizetésre vár 1/.test(kpi) && /Fizetve 2/.test(kpi) && /Bevétel 91\s980\sFt/.test(kpi), `felül az összesítő: fizetésre vár, fizetve, bevétel (${kpi})`);
  const cards = await a.$$eval('[data-rendeles-kartya]', els => els.map(e => e.dataset.rendelesKartya).sort().join(','));
  ok(cards === 'TV-001,TV-002,TV-003', `alapból az összes rendelés (${cards})`);
  await a.click('[data-kpi="pending"]');
  await a.waitForFunction(() => document.querySelectorAll('[data-rendeles-kartya]').length === 1, { timeout: 10000 }).catch(() => {});
  ok(await a.$$eval('[data-rendeles-kartya]', els => els.map(e => e.dataset.rendelesKartya).join(',')) === 'TV-003' && await a.$eval('[data-rendeles-ful="pending"]', e => e.getAttribute('aria-pressed') === 'true'), 'a „Fizetésre vár” kártya beállítja a szűrőt');
  await a.click('[data-rendeles-ful="expired"]');
  await a.waitForSelector('[data-rendeles-ures]', { timeout: 10000 }).catch(() => {});
  await a.click('[data-rendeles-ures] button');
  await a.waitForFunction(() => document.querySelectorAll('[data-rendeles-kartya]').length === 3, { timeout: 10000 }).catch(() => {});
  ok(await a.$eval('[data-rendeles-ful="all"]', e => e.getAttribute('aria-pressed') === 'true'), 'üres szűrésnél „Szűrők törlése” gomb, ami visszaáll az összesre');
  ok(/2026|20\d\d\. \d\d\. \d\d\. \d\d:\d\d/.test(await a.$eval('[data-rendeles-kartya="TV-001"]', e => e.innerText)) && /1 db/.test(await a.$eval('[data-rendeles-kartya="TV-001"]', e => e.innerText)), 'a sorban: dátum magyar formában, tételek száma');
  ok(/2/.test(await a.$eval('[data-webshop-ful="rendelesek"]', e => e.innerText)), 'a fülön az átadásra várók száma');
  await a.click('[data-rendeles-kartya="TV-001"] [data-atadtam]');
  await a.waitForFunction(() => !document.querySelector('[data-rendeles-kartya="TV-001"] [data-atadtam]'), { timeout: 10000 }).catch(() => {});
  const handed = await db.collection('orders').findOne({ orderNumber: 'TV-001' });
  ok(handed.handedOverAt instanceof Date && handed.handedOverBy && /Átadva/.test(await a.$eval('[data-rendeles-kartya="TV-001"]', e => e.innerText)), 'egy gombnyomással átadva, a sorban „Átadva”');
  ok(!!(await db.collection('audit_logs').findOne({ action: 'WEBSHOP ÁTADÁS', details: /TV-001/ })), 'az átadás naplózva');
  await a.click('[data-rendeles-kartya="TV-001"]');
  await a.waitForSelector('[data-atadas-vissza]', { visible: true, timeout: 10000 }).catch(() => {});
  const det = await a.evaluate(() => document.querySelector('[data-rendeles-reszletek]')?.innerText || '');
  ok(/Tételek/i.test(det) && /Idővonal/i.test(det) && /Átadva/.test(det) && !!(await a.$('[data-rendeles-reszletek] a[href^="tel:"]')) && !!(await a.$('[data-rendelesszam-masolas]')), 'részletek: tételek, idővonal, hívható telefonszám, másolható rendelésszám');
  ok(/Technikai részletek/.test(det) && !(await a.evaluate(() => document.querySelector('[data-rendeles-reszletek] details').open)), 'a technikai azonosítók összecsukva');
  await a.evaluate(() => document.querySelector('[data-atadas-vissza]').click());
  await wait(800);
  ok(!(await db.collection('orders').findOne({ orderNumber: 'TV-001' })).handedOverAt, 'az átadás visszavonható');
  ok((await (await fetch(`${BASE}/api/admin-orders/${(await db.collection('orders').findOne({ orderNumber: 'TV-003' }))._id}/handover`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ handedOver: true }) })).status) === 409, 'ki nem fizetett rendelés nem jelölhető átadottnak');
  await a.keyboard.press('Escape');
  await a.waitForFunction(() => !document.querySelector('.ant-drawer-mask'), { timeout: 8000 }).catch(() => {});
  await wait(300);
  await a.click('[data-webshop-ful="termekek"]');
  await a.waitForSelector('[data-webshop-termek]', { timeout: 30000 }).catch(() => {});
  const body = await a.evaluate(() => document.querySelector('[data-webshop-termekek]')?.innerText || '');
  ok(body.includes('Webshopos booster box') && /4 szabad/.test(body) && body.includes('Online fizetés') && body.includes('Látszik') && /nezet=termekek/.test(a.url()), 'Termékek: táblázat készlettel és állapottal, a cím megjegyzi a fület');
  await a.click('[data-termek-nezet="hidden"]');
  await wait(300);
  ok((await a.$$('[data-webshop-termek]')).length === 0 && !!(await a.$('[data-webshop-ures] button')), 'gyorsszűrő: nincs rejtett termék, „Szűrők törlése” gomb');
  await a.click('[data-webshop-ures] button');
  await wait(300);
  const boxRow = await a.$$eval('[data-webshop-termek]', els => els.findIndex(e => e.innerText.includes('Webshopos booster box')));
  await (await a.$$('[data-gyors-kapcsolo="isOpen"]'))[boxRow].click();
  await wait(900);
  ok((await db.collection('preorder_products').findOne({ name: 'Webshopos booster box' })).isOpen === false && !(await a.$('[data-termek-szerkeszto]')), 'a „Látszik” kapcsolóval a listából elrejthető, a szerkesztő nem nyílik meg');

  await a.evaluate(() => [...document.querySelectorAll('[data-webshop-termek]')].find(e => e.innerText.includes('Webshopos booster box')).click());
  await a.waitForSelector('[data-termek-szerkeszto]', { visible: true, timeout: 10000 });
  ok(/Minden mentve/.test(await a.$eval('[data-mentes-sav]', e => e.innerText)) && await a.$eval('[data-termek-mentes]', e => e.disabled), 'szerkesztő: változtatás nélkül „Minden mentve”, a Mentés nem nyomható');
  await a.type('[data-termek-szerkeszto] input[id$="name"]', ' X');
  await wait(200);
  ok(/Nem mentett változtatások/.test(await a.$eval('[data-mentes-sav]', e => e.innerText)), 'módosításkor megjelenik: „Nem mentett változtatások”');
  await a.keyboard.press('Escape');
  await a.waitForSelector('.ant-modal-confirm', { visible: true, timeout: 5000 }).catch(() => {});
  ok(/Elveted a változtatásokat/.test(await a.evaluate(() => document.querySelector('.ant-modal-confirm')?.innerText || '')), 'bezáráskor rákérdez, hogy elveted-e');
  await a.evaluate(() => [...document.querySelectorAll('.ant-modal-confirm button')].find(b => b.textContent.includes('folytatása'))?.click());
  await wait(400);
  await a.click('[data-termek-elvetes]');
  await wait(300);
  ok(await a.$eval('[data-termek-szerkeszto] input[id$="name"]', e => e.value) === 'Webshopos booster box', 'az Elvetés visszaállítja a mentett értéket');
  await a.keyboard.press('Escape');
  await a.waitForFunction(() => !document.querySelector('.ant-drawer-mask'), { timeout: 8000 }).catch(() => {});
  await wait(300);

  await a.click('[data-webshop-uj-termek]');
  await a.waitForSelector('[data-termek-szerkeszto]', { visible: true, timeout: 10000 });
  ok(await a.$eval('[data-termek-aktiv]', e => e.getAttribute('aria-checked') === 'true') && await a.$eval('[data-termek-webshop]', e => e.getAttribute('aria-checked') === 'true'), 'új termék: alapból aktív és online fizethető');
  await a.type('[data-termek-szerkeszto] input[id$="name"]', 'Új próba termék');
  await a.click('[data-termek-szerkeszto] .ant-select');
  await a.waitForSelector('.ant-select-dropdown .ant-select-item-option', { visible: true, timeout: 5000 });
  await a.evaluate(() => [...document.querySelectorAll('.ant-select-dropdown .ant-select-item-option')].find(o => /Pokémon/.test(o.textContent))?.click());
  await a.type('[data-termek-szerkeszto] input[id$="price"]', '12990');
  await a.click('[data-termek-mentes]');
  await a.waitForFunction(() => document.body.innerText.includes('Új próba termék'), { timeout: 10000 }).catch(() => {});
  const created = await db.collection('preorder_products').findOne({ name: 'Új próba termék' });
  ok(created?.shopEnabled === true && created.price === 12990 && created.isOpen === true && created.kind === 'stock' && created.perPersonLimit === 0 && created.stores.length === 0, `mentve: webshopban, 12 990 Ft, minden bolt, korlát nélkül (${created && JSON.stringify({ k: created.kind, l: created.perPersonLimit, s: created.stores })})`);
  await a.click('[data-webshop-beallitasok-gomb]');
  await a.waitForSelector('[data-webshop-beallitasok]', { visible: true, timeout: 10000 }).catch(() => {});
  const set = await a.evaluate(() => document.querySelector('[data-webshop-beallitasok]')?.innerText || '');
  ok(/Próbamód/.test(set) && /Számlázás \(Billingo\)/.test(set) && /átvétel/i.test(set), `Beállítások: fizetés, számlázás, átvétel (${set.slice(0, 80).replace(/\n/g, ' | ')})`);

  const p = await page(b, preTok, 402, 874);
  await p.goto(`${BASE}/admin/webshop?nezet=rendelesek`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-webshop-termekek]', { timeout: 60000 });
  ok(!(await p.$('[data-webshop-ful]')) && !(await p.$('[data-rendelesek]')) && (await p.$$('[data-webshop-termek]')).length >= 2, 'Előrendelés joggal: csak a termékek (kártyákon), fülek és rendelések nélkül');
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 402, 'telefonon nincs kilógás');

  const l = await page(b, ligaTok, 1280, 900);
  await l.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!/\/admin\/webshop/.test(l.url()), `jog nélkül visszavisz az adminra (${l.url().replace(BASE, '')})`);
  console.log('  böngészőhibák:', [...a.errs, ...p.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
