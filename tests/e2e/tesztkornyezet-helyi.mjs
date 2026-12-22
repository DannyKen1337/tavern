// A saját gépen futó tesztkörnyezet (asztali indító: TEST_ENV=1 és TEST_LOCAL=1): belépés nélkül nem az élő oldalra,
// hanem a teszt-belépőre visz (?vissza= a kért címmel), és belépés után oda tér vissza. Az API továbbra is 401.
// A vissza-cím csak saját útvonal lehet (más oldalra nem irányít). Teszt postafiók: a levelek a /teszt-posta oldalra kerülnek,
// a prerelease megerősítő gombja onnan végigpróbálható.
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db: live } = await openDb();
const test = client.db('TavernTeszt');
await test.dropDatabase();
const hash = await bcrypt.hash('Jelszo-12345', 10);
const user = { _id: new ObjectId(), username: 'TavernAdmin', email: 'bolt@pelda.hu', password: hash, role: 'owner', lastSeenChangelog: '9999' };
for (const d of [live, test]) await d.collection('users').insertOne({ ...user });

const raw = (path) => fetch(`${BASE}${path}`, { redirect: 'manual' });
const b = await browser();
try {
  for (const [from, to] of [['/', '/admin?vissza=%2F'], ['/hirek?bolt=debrecen', '/admin?vissza=%2Fhirek%3Fbolt%3Ddebrecen'], ['/admin/levelek', '/admin?vissza=%2Fadmin%2Flevelek']]) {
    const r = await raw(from);
    ok(r.status === 307 && r.headers.get('location') === to, `belépés nélkül ${from} → ${to} (${r.status} ${r.headers.get('location')})`);
  }
  const api = await raw('/api/admin-data');
  ok(api.status === 401, `az API belépés nélkül 401 (${api.status})`);

  // a weboldal ikonja: / → belépő → belépés után vissza a weboldalra
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  ok(new URL(p.url()).pathname === '/admin', `a weboldal belépés nélkül a belépőt nyitja (${p.url()})`);
  await p.waitForSelector('input[type="password"]', { timeout: 60000 });
  await p.type('input#loginId, input[id$="loginId"]', 'TavernAdmin');
  await p.type('input[type="password"]', 'Jelszo-12345');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120000 }), p.keyboard.press('Enter')]);
  await wait(800);
  ok(new URL(p.url()).pathname === '/', `belépés után vissza a weboldalra (${p.url()})`);
  await p.$eval('#hirek', el => el.scrollIntoView({ block: 'start' }));
  await p.waitForFunction(() => [...document.querySelectorAll('#hirek [data-poszt] img:not([data-profilkep])')].some(i => i.complete && i.naturalWidth > 0), { timeout: 20000 }).catch(() => {});
  const demo = await p.$$eval('#hirek [data-poszt="facebook"]', els => els.map(el => ({ who: el.querySelector('b')?.textContent, more: !!el.querySelector('[data-tovabb]'), pics: [...el.querySelectorAll('img:not([data-profilkep])')].filter(i => i.complete && i.naturalWidth > 0).length })));
  ok(demo.length >= 5 && new Set(demo.map(d => d.who)).size === 3 && demo.some(d => d.more) && demo.some(d => d.pics > 0), `a tesztkörnyezetben bemutató Facebook-posztok mindhárom boltból, képpel és „Tovább olvasom”-mal (${demo.length} db)`);

  await test.collection('preorder_products').insertOne({ name: 'Jelvény próba doboz', category: 'Pokémon TCG', price: 9990, stock: 4, kind: 'stock', isOpen: true, shopEnabled: true, createdAt: new Date() });
  await p.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-termekkartya] a', { timeout: 60000 });
  const href = await p.$eval('[data-termekkartya] a', a => a.getAttribute('href'));
  await p.goto(`${BASE}${href}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-kosarba-teszem]', { timeout: 60000 });
  const cover = await p.evaluate(() => {
    const badge = document.querySelector('[data-teszt-jelveny]').getBoundingClientRect();
    const bar = document.querySelector('[data-vasarlas]').getBoundingClientRect();
    const btn = document.querySelector('[data-kosarba-teszem]').getBoundingClientRect();
    const hit = document.elementFromPoint(btn.x + btn.width / 2, btn.y + btn.height / 2);
    const head = document.querySelector('header').getBoundingClientRect();
    const links = [...document.querySelectorAll('header a')].map(a => a.getBoundingClientRect());
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { barFree: !overlaps(badge, bar), tap: !!hit?.closest('[data-kosarba-teszem]'), top: badge.top < head.bottom, linksFree: links.every(l => !overlaps(badge, l)) };
  });
  ok(cover.barFree && cover.tap && cover.top && cover.linksFree, `telefonon a tesztjelvény felül van, nem takarja a „Kosárba teszem” sávot és a fejléc gombjait (${JSON.stringify(cover)})`);
  await p.screenshot({ path: `${SHOTS}teszt-jelveny-termeklap.jpg`, quality: 70 });
  // teszt postafiók: prerelease jelentkezés → a megerősítő levél a /teszt-posta oldalon → a gombja megerősít
  const d = new Date(); d.setDate(d.getDate() + 10);
  const evId = String((await test.collection('tournaments').insertOne({ name: 'Posta próba', date: `${d.toLocaleDateString('sv-SE')}T10:30`, category: 'Pokémon TCG', store: 'debrecen', eventType: 'prerelease', max_players: 5, current_players: 0, queue_count: 0, is_open: true })).insertedId);
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2', timeout: 240000 });
  ok(!!(await p.$('a[data-teszt-posta-link][href="/teszt-posta"]')), 'minden teszt oldalon ott a „Teszt postafiók” link');
  await p.click(`[data-idopont="${evId}"]`);
  for (const [id, v] of [['lastName', 'Posta'], ['firstName', 'Piroska'], ['email', 'piroska@pelda.hu'], ['city', 'Debrecen']]) await p.type(`#pre-${id}`, v);
  await p.click('[data-kuld]');
  await p.waitForSelector('[data-megerosites-kell]', { timeout: 20000 }).catch(() => {});
  ok(!!(await p.$('[data-megerosites-kell]')), 'a tesztben is kéri az e-mailes megerősítést');
  // a × elrejti a jelzést (eltakarta a mögötte lévő gombokat), és lapváltás után sem jön vissza
  await p.click('[data-teszt-jelzes-rejt]');
  await wait(200);
  ok(!(await p.$('[data-tesztkornyezet]')) && !(await p.$('a[data-teszt-posta-link]')), 'a × elrejti a tesztkörnyezet jelzését');
  await p.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2', timeout: 240000 });
  await wait(500);
  ok(!(await p.$('[data-tesztkornyezet]')), 'másik oldalon is rejtve marad');
  await p.goto(`${BASE}/teszt-posta`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-teszt-level]', { timeout: 20000 }).catch(() => {});
  const first = await p.$eval('[data-teszt-level]', e => e.textContent).catch(() => '');
  ok(/Erősítsd meg/.test(first) && first.includes('piroska@pelda.hu'), 'a levél a teszt postafiókban, a címzettel');
  await p.click('[data-teszt-level]');
  await p.waitForSelector('[data-teszt-posta] iframe', { timeout: 10000 });
  await wait(600);
  const frame = await (await p.$('[data-teszt-posta] iframe')).contentFrame();
  const popup = new Promise(res => b.once('targetcreated', t => res(t)));
  await (await frame.$('a[href*="/pokemon/megerosites"]')).click();
  const cp = await (await Promise.race([popup, wait(10000)]))?.page();
  await cp?.waitForSelector('[data-megerosites="done"]', { timeout: 60000 }).catch(() => {});
  ok(!!(await cp?.$('[data-megerosites="done"]')) && !(await test.collection('registrations').findOne({ email: 'piroska@pelda.hu' })).pending, 'a levél gombja megerősíti a jelentkezést');
  await cp?.close();
  await p.bringToFront();
  await p.waitForFunction(() => document.querySelectorAll('[data-teszt-level]').length === 2, { timeout: 15000 }).catch(() => {});
  await p.screenshot({ path: `${SHOTS}teszt-posta.jpg`, quality: 70 });
  ok((await p.$$('[data-teszt-level]')).length === 2 && !(await live.collection('test_mails').countDocuments()), 'a második levél (a lemondó kóddal) magától megjelenik; az élő adatbázisba semmi nem kerül');
  ok((await raw('/api/test-env/posta')).status === 401, 'belépés nélkül a postafiók nem olvasható');

  // idegen vissza-cím: nem visz el a saját oldalról
  const q = await page(await b.createBrowserContext(), null, 402, 874); // új, belépés nélküli böngészőprofil
  await q.goto(`${BASE}/admin?vissza=//pelda.hu/`, { waitUntil: 'networkidle2', timeout: 240000 });
  await q.waitForSelector('input[type="password"]', { timeout: 60000 });
  await q.type('input#loginId, input[id$="loginId"]', 'TavernAdmin');
  await q.type('input[type="password"]', 'Jelszo-12345');
  await Promise.all([q.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120000 }), q.keyboard.press('Enter')]);
  await wait(800);
  ok(new URL(q.url()).host === new URL(BASE).host, `idegen vissza-címre nem irányít át (${q.url()})`);
  console.log('  böngészőhibák:', [...p.errs, ...q.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
