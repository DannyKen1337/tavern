// Nevezési díj (2026-12-16): nem kötelező mező az eseményeknél; ha ki van töltve, forintban látszik a naptár ablakában, az
// eseményoldalon, a jelentkezési oldalon és a Google-jelölésben. A Riftbound eseményeknél nincs (az áruk a saját oldalukon
// van). Az előrendelések termékoldalai a sitemapben, az áruk a termék Google-jelölésében (schema.org Product).
import { openDb, token, browser, page, ok, summary, wait, get, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const act = async (actionType, payload) => {
  const res = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ actionType, payload }) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
const nb = (t) => String(t || '').replace(/ /g, ' ');
const prod = (await db.collection('preorder_products').insertOne({ name: 'Díjas ETB', category: 'Pokémon TCG', price: 21990, stock: 5, isOpen: true, createdAt: new Date() })).insertedId;
const noPrice = (await db.collection('preorder_products').insertOne({ name: 'Ár nélküli doboz', category: 'Pokémon TCG', isOpen: true, createdAt: new Date() })).insertedId;

const b = await browser();
try {
  // mentés: a díj nem kötelező, egész forint
  const r1 = await act('ADD_TOURNAMENT', { name: 'Díjas Commander', category: 'Magic: The Gathering', store: 'debrecen', date: `${day(0)}T23:00`, max_players: 16, price: '2500' });
  const r2 = await act('ADD_TOURNAMENT', { name: 'Díjtalan Draft', category: 'Magic: The Gathering', store: 'debrecen', date: `${day(1)}T18:00`, max_players: 16, price: '' });
  const r3 = await act('ADD_TOURNAMENT', { name: 'Riftbound Nexus Night', category: 'Riftbound', store: 'debrecen', date: `${day(1)}T17:00`, max_players: 16, price: 3000 });
  ok([r1, r2, r3].every(r => r.status === 200 && r.body.success), 'három esemény mentve (díjjal, díj nélkül, Riftbound)');
  const paid = await db.collection('tournaments').findOne({ name: 'Díjas Commander' });
  const free = await db.collection('tournaments').findOne({ name: 'Díjtalan Draft' });
  const rift = await db.collection('tournaments').findOne({ name: 'Riftbound Nexus Night' });
  ok(paid?.price === 2500 && (free?.price ?? null) === null, `a díj számként mentődik, üresen nincs (${paid?.price}, ${free?.price})`);
  const bad = await act('EDIT_TOURNAMENT', { id: String(free._id), price: '12,5' });
  ok(bad.status === 200 && ((await db.collection('tournaments').findOne({ _id: free._id })).price ?? null) === null, 'hibás összeg nem mentődik el');

  // eseményoldal + Google-jelölés
  const html = await (await get(`/esemeny/${paid._id}`)).text();
  const ev = ldOf(html).find(x => x['@type'] === 'Event');
  ok(ev?.offers?.price === 2500 && ev.offers.priceCurrency === 'HUF', `Google: a nevezési díj forintban (${JSON.stringify(ev?.offers)})`);
  ok(/<meta name="description" content="[^"]*Nevezési díj: 2[\s ]500[\s ]Ft/.test(html), 'megosztási leírás: nevezési díj');
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/esemeny/${paid._id}`, { waitUntil: 'networkidle2', timeout: 240000 });
  ok(nb(await p.$eval('[data-ar]', e => e.textContent).catch(() => '')) === 'Nevezési díj: 2 500 Ft', 'eseményoldal: „Nevezési díj: 2 500 Ft”');
  await p.goto(`${BASE}/esemeny/${free._id}`, { waitUntil: 'networkidle2' });
  ok(!(await p.$('[data-ar]')) && !/Nevezési díj/.test(await p.evaluate(() => document.body.innerText)), 'díj nélkül nem látszik semmi');
  const freeLd = ldOf(await (await get(`/esemeny/${free._id}`)).text()).find(x => x['@type'] === 'Event');
  ok(freeLd?.offers && freeLd.offers.price === undefined, 'Google: díj nélkül az offers ár nélkül');

  // Riftbound: a díj nem jelenik meg sehol
  const riftHtml = await (await get(`/esemeny/${rift._id}`)).text();
  const riftLd = ldOf(riftHtml).find(x => x['@type'] === 'Event');
  ok(riftLd && riftLd.offers.price === undefined && !/Nevezési díj/.test(riftHtml), 'Riftbound: nincs nevezési díj (sem az oldalon, sem a Google-nek)');

  // jelentkezési oldal
  await p.goto(`${BASE}/jelentkezes/${paid._id}`, { waitUntil: 'networkidle2' });
  ok(nb(await p.$eval('[data-ar]', e => e.textContent).catch(() => '')) === 'Nevezési díj: 2 500 Ft', 'jelentkezési oldal: a nevezési díj');

  // nyilvános naptár ablaka
  const c = await page(b, null, 402, 874);
  await c.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* */ } });
  await c.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await c.waitForSelector('[aria-label="Előző hónap"]', { timeout: 60000 });
  await wait(500);
  await c.evaluate(() => [...document.querySelectorAll('[data-ujsor] button')].find(x => x.textContent.includes('Díjas Commander'))?.click());
  await c.waitForSelector('.ant-modal-container [data-ar]', { timeout: 10000 }).catch(() => {});
  ok(nb(await c.$eval('.ant-modal-container [data-ar]', e => e.textContent).catch(() => '')) === 'Nevezési díj: 2 500 Ft', 'naptár ablaka: „Nevezési díj: 2 500 Ft”');

  // admin űrlap: a mező Magicnél ott van, Riftboundnál nincs
  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await a.waitForFunction(() => document.body.innerText.includes('Díjas Commander'), { timeout: 60000 });
  await a.evaluate(() => [...document.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === 'Új esemény' || x.textContent.includes('Új esemény')).click());
  await a.waitForSelector('.ant-modal-container', { timeout: 10000 });
  await wait(400);
  const pick = async (label, option) => {
    await a.evaluate((l) => { const item = [...document.querySelectorAll('.ant-form-item')].find(i => i.querySelector('label')?.textContent.includes(l)); const sel = item.querySelector('.ant-select'); (sel.querySelector('input') || sel).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); sel.click(); }, label);
    await wait(400);
    await a.evaluate((o) => [...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(x => x.textContent.includes(o)).click(), option);
    await wait(400);
  };
  const feeField = () => a.evaluate(() => { const i = document.querySelector('[data-nevezesi-dij]'); const item = i?.closest('.ant-form-item'); return item && !item.closest('.ant-form-item-hidden') && item.offsetParent !== null ? item.querySelector('label')?.textContent : null; });
  await pick('Kategória', 'Magic');
  ok(/Nevezési díj \(nem kötelező\)/.test((await feeField()) || ''), `űrlap: Magicnél „Nevezési díj (nem kötelező)” (${await feeField()})`);
  await pick('Kategória', 'Riftbound');
  ok((await feeField()) === null, 'űrlap: Riftboundnál nincs nevezési díj mező');

  // előrendelés: sitemap + Product-jelölés
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  ok(sm.includes(`/elorendeles?termek=${prod}`) && sm.includes(`/elorendeles?termek=${noPrice}`), 'sitemap: a nyitott előrendelések termékoldalai');
  const pre = ldOf(await (await get(`/elorendeles?termek=${prod}`)).text()).find(x => x['@type'] === 'Product');
  ok(pre?.name === 'Díjas ETB' && pre.offers?.price === 21990 && pre.offers.priceCurrency === 'HUF' && pre.offers.availability === 'https://schema.org/PreOrder', `előrendelés: Google-jelölés az árral (${JSON.stringify(pre?.offers)})`);
  ok(!ldOf(await (await get(`/elorendeles?termek=${noPrice}`)).text()).some(x => x['@type'] === 'Product'), 'ár nélküli terméknél nincs Product-jelölés');
  console.log('  böngészőhibák:', [...p.errs, ...c.errs, ...a.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
