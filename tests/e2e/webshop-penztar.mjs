import { SignJWT } from 'jose';
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE, SECRET } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'PenztarTulaj', email: 'pt@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'PenztarTulaj', 'owner');
const t0 = Date.now();
const ins = async (doc, i) => String((await db.collection('preorder_products').insertOne({ category: 'Pokémon TCG', price: 9990, kind: 'stock', isOpen: true, shopEnabled: true, createdAt: new Date(t0 - i * 60000), ...doc })).insertedId);
const gone = await ins({ name: 'Elfogyott ETB', stock: 0, price: 19990 }, 0);
const etb = await ins({ name: 'Raktári ETB', stock: 6, price: 21990, stores: ['miskolc'] }, 1);
const booster = await ins({ name: 'Booster csomag', stock: 30, price: 1990 }, 2);
const tin = await ins({ name: 'Tin doboz', stock: 4, price: 6990 }, 3);
const lor = await ins({ name: 'Lorcana kezdő pakli', category: 'Disney Lorcana', stock: 5, price: 7990, stores: ['debrecen', 'miskolc'] }, 4);
const player = (await db.collection('player_accounts').insertOne({ email: 'jatekos@pelda.hu', name: 'Játékos Jenő', nick: 'Jenő', createdAt: new Date(), sessionVersion: 0 })).insertedId;
await db.collection('orders').insertOne({ orderNumber: 'T261201-AAAAA', accountId: String(player), customer: { name: 'Játékos Jenő', email: 'jatekos@pelda.hu', phone: '+36 30 999 8877' }, items: [], shipping: { type: 'pickup', store: 'debrecen' }, status: 'paid', createdAt: new Date(t0 - 86400000) });
const playerJwt = await new SignJWT({ typ: 'player', id: String(player), sv: 0 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));
const post = (url, body, ip = '10.8.0.1') => fetch(`${BASE}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) });
const mailsTo = async (smtp, email) => { let list = []; for (let i = 0; i < 60 && !list.length; i++) { list = (await smtp.mails()).filter(x => x.to.includes(email)); if (!list.length) await wait(250); } return list; };

const smtp = await startSmtp();
const b = await browser();
try {
  const p = await page(b, null, 1280, 900);
  await p.goto(`${BASE}/webshop/pokemon`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-termekkartya]', { timeout: 60000 });
  const order = await p.$$eval('[data-termekkartya]', els => els.map(e => e.dataset.termekkartya));
  ok(order.at(-1) === gone && order.length === 4, `az elfogyott termék a lista végén (${order.length} db)`);
  ok(!!(await p.$(`[data-termekkartya="${gone}"] [data-ujra-van]`)) && !(await p.$(`[data-termekkartya="${gone}"] [data-kosarba]`)), 'az elfogyott kártyán „Szólj, ha újra van”');
  const foot = await p.$eval('[data-webshop-lablec]', e => e.innerText);
  ok(/Tavern Debrecen/.test(foot) && /JátékCéh/.test(foot) && /Tavern Miskolc/.test(foot) && /info@tavern\.hu/.test(foot) && /ÁSZF/.test(foot) && /Impresszum/.test(foot) && /tavern\.hu főoldal/.test(foot), 'lábléc: boltok, elérhetőség, jogi oldalak, főoldal');

  await p.click(`[data-termekkartya="${gone}"] [data-ujra-van]`);
  await p.waitForSelector('[data-ujra-van-ablak][open]', { visible: true, timeout: 5000 });
  ok(/adatkezelési tájékoztató/.test(await p.$eval('[data-ujra-van-ablak]', e => e.innerText)), 'az ablakban rövid adatkezelési szöveg, linkkel');
  await p.click('[data-ujra-van-kuld]');
  await wait(200);
  ok(await p.$eval('[data-ujra-van-email]', e => e.getAttribute('aria-invalid') === 'true' && document.activeElement === e), 'üres címnél hiba, a fókusz a mezőn');
  await p.type('[data-ujra-van-email]', 'varo@pelda.hu');
  await p.click('[data-ujra-van-kuld]');
  await p.waitForSelector('[data-ujra-van-kesz]', { timeout: 15000 }).catch(() => {});
  ok(!!(await p.$('[data-ujra-van-kesz]')) && !!(await db.collection('restock_requests').findOne({ productId: gone, email: 'varo@pelda.hu' })), 'feliratkozott, a kérés elmentve');
  await p.screenshot({ path: `${SHOTS}webshop-ujra-van.jpg`, quality: 75 });
  await p.keyboard.press('Escape');

  const dup = await post('/api/shop/restock', { productId: gone, email: 'varo@pelda.hu' });
  ok(dup.status === 200 && (await db.collection('restock_requests').countDocuments({ productId: gone })) === 1, 'ugyanaz a cím másodszor nem kerül be újra');
  const inStock = await post('/api/shop/restock', { productId: booster, email: 'varo@pelda.hu' });
  ok(inStock.status === 409, `kapható terméknél nem lehet feliratkozni (${inStock.status})`);
  const badMail = await post('/api/shop/restock', { productId: gone, email: 'x@nincs-level.hu' }, '10.8.0.2');
  ok(badMail.status === 400 && (await badMail.json()).field === 'email', 'nem létező domainre nem');
  const hp = await post('/api/shop/restock', { productId: gone, email: 'bot@pelda.hu', website: 'spam' }, '10.8.0.3');
  ok(hp.status === 200 && !(await db.collection('restock_requests').findOne({ email: 'bot@pelda.hu' })), 'a csapda-mezőt kitöltő robot nem kerül be');
  let codes = [];
  for (let i = 0; i < 11; i++) codes.push((await post('/api/shop/restock', { productId: gone, email: 'sok@pelda.hu' }, `10.8.1.${i}`)).status);
  ok(codes.slice(0, 10).every(c => c === 200) && codes[10] === 429, `egy címről óránként 10 kérés (${codes.join(',')})`);

  const quick = await fetch(`${BASE}/api/admin-products/${gone}/quick`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ stock: 3 }) });
  ok(quick.status === 200, `a készlet feltöltése az adminból (${quick.status})`);
  const mails = await mailsTo(smtp, 'varo@pelda.hu');
  ok(mails.length === 1 && /Újra kapható: Elfogyott ETB/.test(mails[0].subject) && /\/webshop\/pokemon\/elfogyott-etb/.test(mails[0].html), 'feltöltés után megy a levél a termék linkjével');
  await wait(800);
  ok(!(await db.collection('restock_requests').findOne({ productId: gone })), 'kiküldés után a feliratkozások törlődnek');

  await p.goto(`${BASE}/webshop/pokemon/raktari-etb`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-tovabbi-termekek]', { timeout: 30000 });
  const rel = await p.evaluate(() => ({ title: document.querySelector('[data-tovabbi-termekek] h2').innerText, ids: [...document.querySelectorAll('[data-tovabbi-termekek] [data-termekkartya]')].map(e => e.dataset.termekkartya) }));
  ok(/További Pokémon TCG termékek/.test(rel.title) && rel.ids.length === 3 && !rel.ids.includes(etb) && !rel.ids.includes(lor), `terméklap: további ugyanabból a játékból, a termék nélkül (${rel.ids.length})`);
  await p.screenshot({ path: `${SHOTS}webshop-tovabbi.jpg`, quality: 70, fullPage: true });
  await p.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2' });
  const lorLink = await p.$eval(`[data-termekkartya="${lor}"] a[href^="/webshop/"]`, a => a.getAttribute('href'));
  await p.goto(`${BASE}${lorLink}`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-kosarba-teszem]', { timeout: 30000 });
  ok(!(await p.$('[data-tovabbi-termekek]')), 'ha nincs más termék a játékból, nincs üres fejléc');

  await p.goto(`${BASE}/webshop/kosar`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-kosar-ures]', { timeout: 30000 });
  const empty = await p.evaluate(() => ({ picks: document.querySelectorAll('[data-ajanlott] [data-termekkartya]').length, games: [...document.querySelectorAll('[data-jatek-linkek] a')].map(a => a.getAttribute('href')), out: !!document.querySelector('[data-ajanlott] [data-elfogyott]') }));
  ok(empty.picks === 4 && empty.games.includes('/webshop/pokemon') && !empty.out, `üres kosár: ajánlott termékek (${empty.picks}) és játék-linkek`);
  await p.screenshot({ path: `${SHOTS}webshop-ures-kosar.jpg`, quality: 70, fullPage: true });

  await p.evaluate((a, c) => { localStorage.setItem('tavern_kosar', JSON.stringify([{ productId: a, quantity: 1 }, { productId: c, quantity: 1 }])); localStorage.removeItem('tavern-webshop-bolt'); }, booster, lor);
  await p.reload({ waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-penztar]', { timeout: 30000 });
  const labels = await p.$$eval('[data-penztar] label[for]', els => els.map(l => l.getAttribute('for')));
  ok(['kosar-nev', 'kosar-email', 'kosar-tel'].every(id => labels.includes(id)) && await p.$eval('label[for="kosar-nev"]', l => l.getBoundingClientRect().bottom <= document.getElementById('kosar-nev').getBoundingClientRect().top + 1), 'állandó feliratok a mezők fölött');
  ok(/Kártyával fizetsz a Stripe biztonságos oldalán\./.test(await p.$eval('[data-fizetes-szoveg]', e => e.innerText)), 'a fizetési szöveg');
  ok(await p.$$eval('[data-bolt]:checked', els => els.length) === 0, 'két közös boltnál nincs előre kiválasztva');
  await p.type('#kosar-email', 'vevo@pelda.hu');
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await p.click('[data-fizetes]');
  await wait(900);
  const err = await p.evaluate(() => ({ active: document.activeElement?.dataset?.bolt || document.activeElement?.id, invalid: document.querySelector('#kosar-nev').getAttribute('aria-invalid'), top: document.querySelector('[data-bolt-valaszto]').getBoundingClientRect().top, h: innerHeight }));
  ok(err.active === 'debrecen' && err.invalid === 'true' && err.top > 0 && err.top < err.h, `hibánál az első hibás mezőhöz görget és fókuszál (${JSON.stringify(err)})`);
  await p.screenshot({ path: `${SHOTS}webshop-penztar-hiba.jpg`, quality: 75 });
  await p.click('[data-bolt="miskolc"]');
  await p.reload({ waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-penztar]', { timeout: 30000 });
  ok(await p.$eval('[data-bolt="miskolc"]', e => e.checked), 'a legutóbb választott bolt újra be van jelölve');
  await p.evaluate((a) => localStorage.setItem('tavern_kosar', JSON.stringify([{ productId: a, quantity: 1 }])), etb);
  await p.reload({ waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-penztar]', { timeout: 30000 });
  ok(await p.$eval('[data-bolt="miskolc"]', e => e.checked) && await p.$$eval('[data-bolt]', els => els.length) === 1, 'egy közös boltnál magától kiválasztja');

  const q = await page(await b.createBrowserContext(), null, 402, 874);
  await q.setCookie({ name: 'tavern_jatekos', value: playerJwt, domain: 'localhost', path: '/' });
  await q.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await q.evaluate((a) => localStorage.setItem('tavern_kosar', JSON.stringify([{ productId: a, quantity: 1 }])), booster);
  await q.goto(`${BASE}/webshop/kosar`, { waitUntil: 'networkidle2' });
  await q.waitForSelector('[data-penztar]', { timeout: 30000 });
  const pre = await q.evaluate(() => ['kosar-nev', 'kosar-email', 'kosar-tel'].map(id => document.getElementById(id).value));
  ok(pre[0] === 'Játékos Jenő' && pre[1] === 'jatekos@pelda.hu' && pre[2] === '+36 30 999 8877', `belépett játékosnál előtöltve: név, e-mail, telefon (${pre.join(' | ')})`);
  await q.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2' });
  await db.collection('preorder_products').updateOne({ name: 'Tin doboz' }, { $set: { stock: 0 } });
  await fetch(`${BASE}/api/admin-products/${tin}/quick`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ isOpen: true }) });
  await q.reload({ waitUntil: 'networkidle2' });
  await q.waitForSelector(`[data-termekkartya="${tin}"] [data-ujra-van]`, { timeout: 30000 });
  await q.click(`[data-termekkartya="${tin}"] [data-ujra-van]`);
  await q.waitForFunction(() => document.querySelector('[data-ujra-van-ablak][open] [data-ujra-van-email]')?.value === 'jatekos@pelda.hu', { timeout: 10000 }).catch(() => {});
  ok(await q.$eval('[data-ujra-van-ablak][open] [data-ujra-van-email]', e => e.value) === 'jatekos@pelda.hu', 'belépett játékosnál az értesítő e-mail-címe előtöltve');
  await q.screenshot({ path: `${SHOTS}webshop-ujra-van-telefon.jpg`, quality: 75 });
} finally {
  await b.close();
  await smtp.close();
  await client.close();
}
summary();
