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

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector('[data-oldalsav]', { timeout: 60000 });
  ok(!!(await a.$('[data-oldalsav] a[href="/admin/webshop"]')) && !(await a.$('[data-oldalsav] a[href="/admin/rendelesek"]')), 'oldalsáv: „Webshop” menüpont, a külön „Rendelések” helyett');
  await a.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2' });
  await a.waitForSelector('[data-webshop-ful]', { timeout: 60000 });
  const tabs = await a.$$eval('[data-webshop-ful]', els => els.map(e => e.dataset.webshopFul).join(','));
  ok(tabs === 'rendelesek,termekek,beallitasok', `a tulajdonos mindhárom fület látja (${tabs})`);
  await a.waitForSelector('[data-rendelesek]', { timeout: 30000 }).catch(() => {});
  ok(!!(await a.$('[data-rendelesek]')), 'alapból a Rendelések fül');
  await a.click('[data-webshop-ful="termekek"]');
  await a.waitForFunction(() => document.body.innerText.includes('Webshopos booster box'), { timeout: 30000 }).catch(() => {});
  const body = await a.evaluate(() => document.body.innerText);
  ok(body.includes('Webshopos booster box') && !body.includes('Csak előrendelés') && /nezet=termekek/.test(a.url()), 'Termékek fül: csak az online fizethető termékek, a cím megjegyzi a fület');
  await a.click('[data-webshop-uj-termek]');
  await a.waitForSelector('[data-termek-webshop]', { timeout: 10000 }).catch(() => {});
  ok(await a.$eval('[data-termek-webshop]', e => e.getAttribute('aria-checked') === 'true').catch(() => false), 'az új termék alapból online fizethető');
  await a.keyboard.press('Escape'); await wait(400);
  await a.click('[data-webshop-ful="beallitasok"]');
  await a.waitForSelector('[data-webshop-beallitasok]', { timeout: 10000 }).catch(() => {});
  const set = await a.evaluate(() => document.querySelector('[data-webshop-beallitasok]')?.innerText || '');
  ok(/Próbamód/.test(set) && /Számlázás \(Billingo\)/.test(set) && /Személyes átvétel|Átvétel a boltban/i.test(set), `Beállítások: fizetés, számlázás, átvétel (${set.slice(0, 80).replace(/\n/g, ' | ')})`);

  const p = await page(b, preTok, 402, 874);
  await p.goto(`${BASE}/admin/webshop?nezet=rendelesek`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-webshop-ful]', { timeout: 60000 });
  const preTabs = await p.$$eval('[data-webshop-ful]', els => els.map(e => e.dataset.webshopFul).join(','));
  ok(preTabs === 'termekek,beallitasok', `Előrendelés joggal: Termékek és Beállítások, Rendelések nélkül (${preTabs})`);
  const tabH = await p.$eval('[data-webshop-ful]', e => e.getBoundingClientRect().height);
  ok(tabH >= 44 && await p.evaluate(() => document.documentElement.scrollWidth) <= 402, `telefonon a fülek érinthetők, nincs kilógás (${Math.round(tabH)} px)`);

  const l = await page(b, ligaTok, 1280, 900);
  await l.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!/\/admin\/webshop/.test(l.url()), `jog nélkül visszavisz az adminra (${l.url().replace(BASE, '')})`);
  console.log('  böngészőhibák:', [...a.errs, ...p.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
