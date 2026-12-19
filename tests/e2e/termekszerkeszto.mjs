import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const liga = (await db.collection('users').insertOne({ username: 'Ligas', email: 'l@x.hu', password: 'x', role: 'admin', features: ['leagues'], lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const ligaTok = await token(liga, 'Ligas', 'admin');
const act = async (actionType, payload, cookie = tok) => {
  const res = await fetch(`${BASE}/api/admin-preorders`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${cookie}` }, body: JSON.stringify({ actionType, payload }) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const base = { name: 'Készletes booster box', category: 'Pokémon TCG', perPersonLimit: 2, price: 45990, stock: 4, stores: ['debrecen'] };

const b = await browser();
try {
  const saved = await act('SAVE_PRODUCT', { ...base, kind: 'stock', shopEnabled: true, isOpen: false, weightGrams: 900, dimensions: { lengthCm: 30, widthCm: 20, heightCm: 10 }, reservedStock: 50, createdBy: 'hamis' });
  ok(saved.status === 200, `webshop-termék mentve (${saved.status} ${saved.body.error || ''})`);
  const p = await db.collection('preorder_products').findOne({ name: base.name });
  ok(p.kind === 'stock' && p.shopEnabled === true && p.isOpen === false && p.weightGrams === 900 && p.dimensions?.heightCm === 10, 'típus, online fizetés, rejtett, súly és méret mentve');
  ok(p.reservedStock === 0 && p.createdBy === 'Tulaj', 'a nem engedélyezett mezők (foglalt darab, létrehozó) nem írhatók felül');
  const noPrice = await act('SAVE_PRODUCT', { ...base, name: 'Ár nélküli', price: null, shopEnabled: true });
  ok(noPrice.status === 400 && /ár/i.test(noPrice.body.error || ''), `online fizetéshez ár kell (${noPrice.body.error})`);
  const foreign = await act('SAVE_PRODUCT', { ...base, name: 'Idegen kép', images: ['https://gonosz.hu/x.webp'] });
  ok(foreign.status === 400, 'idegen képcím nem menthető');
  const partial = await act('SAVE_PRODUCT', { id: String(p._id), ...base, name: 'Átnevezett box' });
  const after = await db.collection('preorder_products').findOne({ _id: p._id });
  ok(partial.status === 200 && after.name === 'Átnevezett box' && after.shopEnabled === true && after.weightGrams === 900, 'a régi űrlapról mentve a webshop-mezők megmaradnak');

  const form = new FormData();
  form.append('image', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), 'x.png');
  const denied = await fetch(`${BASE}/api/admin-preorders/image`, { method: 'POST', headers: { Cookie: `tavern_session=${ligaTok}` }, body: form });
  ok(denied.status === 403, `képfeltöltés jog nélkül: 403 (${denied.status})`);
  const anon = await fetch(`${BASE}/api/admin-preorders/image`, { method: 'POST', body: form });
  ok(anon.status === 401, `képfeltöltés belépés nélkül: 401 (${anon.status})`);

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin/elorendeles`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForFunction(() => [...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Új termék'), { timeout: 60000 });
  await a.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Új termék').click());
  await a.waitForSelector('[data-kep-feltoltes]', { timeout: 10000 }).catch(() => {});
  ok(!!(await a.$('[data-kep-feltoltes]')) && !!(await a.$('[data-termek-tipus]')) && !!(await a.$('[data-termek-webshop]')) && !!(await a.$('[data-termek-aktiv]')) && !!(await a.$('[data-szallitasi-adatok]')), 'űrlap: képfeltöltés, típus, online fizetés, aktív/rejtett, szállítási adatok');
  await wait(600);
  const h = await a.$eval('[data-kep-feltoltes]', e => e.getBoundingClientRect().height);
  ok(h >= 44, `a feltöltő mező jól érinthető (${Math.round(h)} px)`);
  await a.click('[data-termek-webshop]');
  await a.evaluate(() => [...document.querySelectorAll('.ant-modal button')].find(x => x.textContent.trim() === 'Felvétel').click());
  await wait(600);
  ok(/Online fizetéshez adj meg 0-nál nagyobb árat/.test(await a.evaluate(() => document.querySelector('.ant-modal')?.innerText || '')), 'online fizetés ár nélkül: hiba a mező alatt');
  console.log('  böngészőhibák:', a.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
