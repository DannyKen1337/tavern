// Előrendelés: átvétel helye (2026-12-01, a felhasználó kérése). Csak a mostantól létrehozott termékeknél (pickupChoice),
// a már futó előrendeléseknél nincs választó (a felhasználó kérése). Az előrendelő kiválasztja, melyik boltban veszi át,
// de csak a termékhez megadott boltok közül (üres: mind a három); egy boltos terméknél nincs választás, kiírja a boltot.
// Több terméknél azok a boltok, ahol mindegyik átvehető; ha nincs ilyen, külön kell leadni. A szerver is ellenőrzi.
// A régi (választás előtti) sorok változatlanok, az adminban „—”. Az admin listában, a kártya összesítőjében, az
// Excelben, a visszaigazoló levélben és a „Megérkezett” levélben ({bolt}) is a választott bolt. Hamis SMTP (levelezős kör).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'AtvTulaj', email: 'at@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'AtvTulaj', 'owner');
const ins = async (doc) => String((await db.collection('preorder_products').insertOne({ category: 'Riftbound', price: 9990, isOpen: true, pickupChoice: true, createdAt: new Date(), ...doc })).insertedId);
const A = await ins({ name: 'Gift of the Rift', stores: ['debrecen', 'miskolc'] });
const B = await ins({ name: 'Minden boltos doboz', category: 'Pokémon TCG' });
const C = await ins({ name: 'JátékCéh különkiadás', category: 'One Piece Card Game', stores: ['jatekceh'] });
// a funkció előtt létrehozott, már futó előrendelés: nincs választó
const D = await ins({ name: 'Régi futó doboz', category: 'Disney Lorcana', stores: ['debrecen', 'miskolc'], pickupChoice: undefined });
await db.collection('preorders').insertOne({ productId: A, name: 'Régi Rezső', email: 'rezso@pelda.hu', phone: '+36 30 444 4444', quantity: 1, date: new Date(Date.now() - 86400000) });

let n = 0;
const person = () => ({ name: `Vevő ${++n}`, email: `vevo${n}@pelda.hu`, phone: `+36 30 555 00${String(n).padStart(2, '0')}`, acceptTerms: true });
const pub = async (body) => {
  const r = await fetch(`${BASE}/api/preorders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.0.${n}` }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const row = (email, productId) => db.collection('preorders').findOne({ email, productId });
const mailTo = async (smtp, email) => { let m = null; for (let i = 0; i < 50 && !m; i++) { m = (await smtp.mails()).find(x => x.to.includes(email)); if (!m) await wait(200); } return m; };

const smtp = await startSmtp();
const b = await browser();
try {
  // --- szerver ---
  let v = person();
  let r = await pub({ ...v, items: [{ productId: A, quantity: 1 }] });
  ok(r.status === 400 && r.data.field === 'pickup' && !(await row(v.email, A)), `több boltos terméknél kötelező a bolt (${r.status}, ${r.data.error})`);
  r = await pub({ ...v, items: [{ productId: A, quantity: 1 }], pickupStore: 'jatekceh' });
  ok(r.status === 400 && r.data.field === 'pickup', 'olyan bolt, ahol a termék nem vehető át, nem választható');
  r = await pub({ ...v, items: [{ productId: A, quantity: 1 }], pickupStore: 'miskolc' });
  ok(r.status === 200 && (await row(v.email, A))?.pickupStore === 'miskolc', 'a választott bolt elmentve');
  const conf = await mailTo(smtp, v.email);
  ok(/átvétel: Tavern Miskolc/.test(conf?.html || ''), 'a visszaigazoló levélben a választott bolt');
  const miskolcBuyer = v.email;

  v = person();
  r = await pub({ ...v, items: [{ productId: A, quantity: 1 }, { productId: C, quantity: 1 }], pickupStore: 'debrecen' });
  ok(r.status === 400 && r.data.field === 'items' && /külön/.test(r.data.error), 'ha nincs közös bolt, külön kell leadni');
  r = await pub({ ...v, items: [{ productId: C, quantity: 1 }] });
  ok(r.status === 200 && (await row(v.email, C))?.pickupStore === 'jatekceh', 'egy boltos terméknél magától az a bolt (régi oldalról küldve is)');
  v = person();
  r = await pub({ ...v, items: [{ productId: A, quantity: 1 }, { productId: B, quantity: 2 }], pickupStore: 'debrecen' });
  ok(r.status === 200 && (await row(v.email, A))?.pickupStore === 'debrecen' && (await row(v.email, B))?.pickupStore === 'debrecen', 'két termék közös boltban: mindkét sorban a bolt');
  ok(!(await db.collection('preorders').findOne({ email: 'rezso@pelda.hu' })).pickupStore, 'a régi előrendelés változatlan (nincs bolt)');
  v = person();
  r = await pub({ ...v, items: [{ productId: D, quantity: 1 }] });
  ok(r.status === 200 && !(await row(v.email, D))?.pickupStore, 'a már futó (régi) terméknél nem kell boltot választani, és nem is ment');
  r = await pub({ ...v, items: [{ productId: D, quantity: 1 }, { productId: A, quantity: 1 }], pickupStore: 'miskolc' });
  ok(r.status === 200 && (await row(v.email, A))?.pickupStore === 'miskolc' && !(await row(v.email, D))?.pickupStore, 'régi és új együtt: csak az új termék sorában a bolt');
  // új termék létrehozása az adminban: megkapja a jelölést
  const created = await fetch(`${BASE}/api/admin-preorders`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'SAVE_PRODUCT', payload: { name: 'Frissen felvett doboz', category: 'Pokémon TCG', stores: ['debrecen', 'jatekceh'], perPersonLimit: 0 } }) }).then(x => x.json());
  ok((await db.collection('preorder_products').findOne({ name: 'Frissen felvett doboz' }))?.pickupChoice === true && !!created.id, 'az adminban felvett új termék választós lesz');
  const oldDoc = await db.collection('preorder_products').findOne({ name: 'Régi futó doboz' });
  await fetch(`${BASE}/api/admin-preorders`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'SAVE_PRODUCT', payload: { id: D, name: 'Régi futó doboz', category: 'Disney Lorcana', stores: oldDoc.stores, description: 'szerkesztve', perPersonLimit: 0 } }) });
  ok(!(await db.collection('preorder_products').findOne({ _id: oldDoc._id })).pickupChoice, 'a régi termék szerkesztése után sem lesz választós')

  // --- nyilvános oldal, telefonon ---
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/elorendeles?termek=${A}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-atvetel-valaszto]', { timeout: 30000 }).catch(() => {});
  const opts = await p.$$eval('[data-atvetel-bolt]', els => els.map(e => ({ id: e.dataset.atvetelBolt, text: e.textContent, h: e.getBoundingClientRect().height })));
  ok(opts.map(o => o.id).join(',') === 'debrecen,miskolc' && /Melyik boltban veszed át\?/.test(await p.evaluate(() => document.body.innerText)), `csak a termék boltjai választhatók (${opts.map(o => o.text).join(', ')})`);
  ok(opts.every(o => o.h >= 48), "a választók legalább 48 px magasak");
  v = person();
  await p.type('#elo-name', v.name);
  await p.type('#elo-email', v.email);
  await p.type('#elo-phone', v.phone);
  await p.$eval('[data-aszf] input', e => e.click());
  await p.click('button[type="submit"]');
  await wait(600);
  ok(/Válaszd ki, melyik boltban veszed át\./.test(await p.evaluate(() => document.body.innerText)) && !(await row(v.email, A)), 'bolt nélkül nem küldi el, és szól');
  await p.click('[data-atvetel-bolt="debrecen"]');
  ok(await p.$eval('#atvetel-debrecen', i => i.checked), 'a bolt kiválasztható (az egész gomb koppintható)');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'telefonon nincs vízszintes görgetés');
  await p.screenshot({ path: `${SHOTS}elorendeles-atvetel.jpg`, quality: 60, fullPage: true });
  await p.click('button[type="submit"]');
  await p.waitForSelector('[data-atvetel-kesz]', { timeout: 20000 }).catch(() => {});
  ok(/Átvétel: Tavern Debrecen/.test(await p.$eval('[data-atvetel-kesz]', e => e.textContent).catch(() => '')) && (await row(v.email, A))?.pickupStore === 'debrecen', 'elküldve; a köszönő oldalon a bolt');

  // régi, már futó termék: nincs választó, nincs „Átvétel:” sor sem
  await p.goto(`${BASE}/elorendeles?termek=${D}`, { waitUntil: 'networkidle2' });
  ok(!(await p.$('[data-atvetel-valaszto]')) && !(await p.$('[data-atvetel-egy]')), 'a már futó előrendelésnél nincs bolt választó');
  // egy boltos termék: nincs választás, csak kiírja
  await p.goto(`${BASE}/elorendeles?termek=${C}`, { waitUntil: 'networkidle2' });
  ok(!(await p.$('[data-atvetel-valaszto]')) && /Átvétel: JátékCéh/.test(await p.$eval('[data-atvetel-egy]', e => e.textContent).catch(() => '')), 'egy boltos terméknél nincs választó, kiírja a boltot');
  // a bolt linkjéről jövőnél az a bolt az alap
  await p.goto(`${BASE}/elorendeles?bolt=miskolc`, { waitUntil: 'networkidle2' });
  await p.click(`[data-termek="${A}"]`);
  await p.waitForSelector('[data-atvetel-valaszto]', { timeout: 10000 }).catch(() => {});
  ok(await p.$eval('#atvetel-miskolc', i => i.checked).catch(() => false), 'a bolt linkjéről jövőnél az a bolt van kiválasztva');
  // két termék, nincs közös bolt: szól
  await p.goto(`${BASE}/elorendeles`, { waitUntil: 'networkidle2' });
  await p.click(`[data-termek="${A}"]`);
  await p.click(`[data-termek="${C}"]`);
  await wait(300);
  ok(!!(await p.$('[data-atvetel-nincs]')), 'két termék közös bolt nélkül: kiírja, hogy külön kell leadni');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');

  // --- admin ---
  const ad = await page(b, tok, 1280, 900);
  await ad.goto(`${BASE}/admin/elorendeles`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ad.waitForSelector(`[data-termek-kartya="${A}"]`, { timeout: 30000 }).catch(() => {});
  await ad.evaluate((id) => document.querySelector(`[data-jelentkezok="${id}"]`)?.click(), A);
  await ad.waitForSelector('[data-elorendelo]', { timeout: 10000 }).catch(() => {});
  const tags = await ad.$$eval('[data-elorendelok-ablak] [data-atvetel-sor]', els => els.map(e => e.textContent).sort());
  ok(tags.join(',') === 'Tavern Debrecen,Tavern Debrecen,Tavern Miskolc,Tavern Miskolc', `a listában az átvétel helye (${tags.join(', ')})`);
  ok(/Átvétel szerint: Tavern Debrecen: 2 db · Tavern Miskolc: 2 db · nincs megadva: 1 db/.test(await ad.$eval(`[data-termek-kartya="${A}"] [data-atvetel-osszesito]`, e => e.textContent).catch(() => '')), 'a kártyán boltonkénti összesítő (a régi sor „nincs megadva”)');
  const xl = await fetch(`${BASE}/api/admin-preorders/export?productId=${A}`, { headers: { Cookie: `tavern_session=${tok}` } });
  ok(xl.status === 200 && (await xl.arrayBuffer()).byteLength > 1000, 'az Excel letölthető (benne az „Átvétel helye” oszlop)');
  await ad.screenshot({ path: `${SHOTS}elorendeles-atvetel-admin.jpg`, quality: 60 });
  await ad.keyboard.press('Escape'); await wait(500);

  // „Megérkezett”: a levélben mindenkinek a saját boltja
  await ad.click(`[data-termek-kartya="${A}"] [data-megerkezett]`);
  await ad.waitForSelector('#ertesites-szoveg', { timeout: 10000 }).catch(() => {});
  const body = await ad.$eval('#ertesites-szoveg', i => i.value).catch(() => '');
  ok(body.includes('átveheted itt: {bolt}.'), 'a „Megérkezett” alapszövegben a {bolt} helyőrző');

  // boltonként: ha előbb csak Miskolcra érkezik meg, csak az ottaniak kapják meg
  const storeOpts = await ad.$$eval('[data-ertesites-bolt-opcio]', els => els.map(e => e.dataset.ertesitesBoltOpcio));
  ok(storeOpts.join(',') === 'debrecen,miskolc', `az ablakban választható, melyik boltba érkezett meg (${storeOpts.join(', ')})`);
  await ad.evaluate(() => document.querySelector('[data-ertesites-bolt-opcio="miskolc"]')?.closest('label')?.click());
  await wait(300);
  const miskolcRows = await db.collection('preorders').find({ productId: A, pickupStore: 'miskolc' }).toArray();
  const debRows = await db.collection('preorders').find({ productId: A, pickupStore: 'debrecen' }).toArray();
  ok(new RegExp(`Címzettek: ${miskolcRows.length} fő \\(Tavern Miskolc\\)`).test(await ad.$eval('[data-ertesites]', e => e.textContent)), `Miskolcot választva csak az ottani ${miskolcRows.length} címzett`);
  await ad.screenshot({ path: `${SHOTS}elorendeles-ertesites-bolt.jpg`, quality: 60 });
  const adminPost = (payload) => fetch(`${BASE}/api/admin-preorders`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'SEND_ARRIVAL_NOTICE', payload }) });
  ok((await adminPost({ productId: A, subject: 'Megérkezett', body, store: 'jatekceh' })).status === 400, 'olyan boltra, ahol a termék nem vehető át, nem küldhető');
  ok((await adminPost({ productId: A, subject: 'Megérkezett', body, store: 'miskolc' })).status === 200, 'a miskolci értesítő kiment');
  for (let i = 0; i < 25; i++) { if ((await smtp.mails()).filter(x => /Megérkezett/.test(x.subject)).length >= miskolcRows.length) break; await wait(200); }
  const arrived = (await smtp.mails()).filter(x => /Megérkezett/.test(x.subject));
  ok(miskolcRows.every(r => arrived.some(m => m.to.includes(r.email))) && !debRows.some(r => arrived.some(m => m.to.includes(r.email))) && !arrived.some(m => m.to.includes('rezso@pelda.hu')), 'csak a miskolci átvevők kapták meg (a debreceniek és a bolt nélküliek nem)');
  ok((await db.collection('preorder_products').findOne({ name: 'Gift of the Rift' }))?.arrivalByStore?.miskolc?.count === miskolcRows.length, 'a terméken boltonként megjegyezve');
  await ad.keyboard.press('Escape');
  await ad.reload({ waitUntil: 'networkidle2' });
  await ad.waitForSelector('[data-ertesitve-bolt="miskolc"]', { timeout: 20000 }).catch(() => {});
  ok(/Megérkezett: Tavern Miskolc/.test(await ad.$eval('[data-ertesitve-bolt="miskolc"]', e => e.textContent).catch(() => '')), 'a kártyán: „Megérkezett: Tavern Miskolc” címke');

  // később mindenkinek (aki már megkapta, alapból kimarad)
  const sent = await fetch(`${BASE}/api/admin-preorders`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'SEND_ARRIVAL_NOTICE', payload: { productId: A, subject: 'Megérkezett', body } }) });
  ok(sent.status === 200, 'az értesítő kiment');
  const mm = await mailTo(smtp, miskolcBuyer).then(async () => { let m = null; for (let i = 0; i < 50 && !m; i++) { m = (await smtp.mails()).find(x => x.to.includes(miskolcBuyer) && /Megérkezett/.test(x.subject)); if (!m) await wait(200); } return m; });
  const old = (await smtp.mails()).find(x => x.to.includes('rezso@pelda.hu'));
  ok(/átveheted itt: Tavern Miskolc\./.test(mm?.text || '') && /átveheted itt: Tavern Debrecen, Tavern Miskolc\./.test(old?.text || ''), `a levélben a vásárló saját boltja (a régi sornál a termék boltjai) [${(mm?.text || '').split('\n').find(l => /átveh/.test(l))} | ${(old?.text || '').split('\n').find(l => /átveh/.test(l))}]`);
  console.log('  böngészőhibák (admin):', ad.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
